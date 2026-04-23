'use server'

import { createClient } from '@/lib/supabase/server'

const WEATHER_API_ENDPOINT = 'https://api.weather.gov/points/37.6872,-97.3301' // Wichita, KS

export async function getWeatherData() {
  try {
    // Get grid point data for Wichita
    const gridResponse = await fetch(WEATHER_API_ENDPOINT, {
      headers: { 'User-Agent': '(Elevate HVAC, contact@elevate.local)' },
    })

    if (!gridResponse.ok) {
      throw new Error('Failed to fetch grid data')
    }

    const grid = await gridResponse.json()
    const forecastUrl = grid.properties.forecast

    // Get forecast
    const forecastResponse = await fetch(forecastUrl, {
      headers: { 'User-Agent': '(Elevate HVAC, contact@elevate.local)' },
    })

    if (!forecastResponse.ok) {
      throw new Error('Failed to fetch forecast')
    }

    const forecast = await forecastResponse.json()
    const periods = forecast.properties.periods || []

    // Extract current conditions and 5-day forecast
    const current = periods[0] || {}
    const fiveDayForecast = periods.slice(0, 10).filter((_, i) => i % 2 === 0) // Every other period (daily)

    return {
      success: true,
      current: {
        temperature: current.temperature,
        shortForecast: current.shortForecast,
        windSpeed: current.windSpeed,
        isDaytime: current.isDaytime,
      },
      forecast: fiveDayForecast.map((period: any) => ({
        name: period.name,
        temperature: period.temperature,
        shortForecast: period.shortForecast,
        windSpeed: period.windSpeed,
      })),
    }
  } catch (error) {
    console.error('Weather fetch error:', error)
    return {
      success: false,
      error: 'Unable to fetch weather data',
    }
  }
}

export async function getHVACWeatherAdvisory(temperature: number, humidity: number) {
  try {
    const supabase = await createClient()
    
    // Get user's preferred settings
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      return { success: false, error: 'Not authenticated' }
    }

    const { data: comfort } = await supabase
      .from('comfort_profiles')
      .select('preferred_temp, preferred_humidity')
      .eq('user_id', session.user.id)
      .single()

    const advisories = []

    // Temperature advisory
    if (temperature > 88) {
      advisories.push({
        icon: 'hot',
        text: 'High heat alert: Your AC will work hard today. Consider pre-cooling before Evergy peak hours (3-7 PM).',
      })
    } else if (temperature < 32) {
      advisories.push({
        icon: 'cold',
        text: 'Freezing alert: Furnace will run frequently. Ensure your system is serviced for winter.',
      })
    }

    // Humidity advisory
    if (humidity > 70) {
      advisories.push({
        icon: 'humid',
        text: 'High humidity: Consider running your dehumidifier or AC set to dehumidify mode.',
      })
    } else if (humidity < 20) {
      advisories.push({
        icon: 'dry',
        text: 'Very dry conditions: Consider using a humidifier to protect respiratory health.',
      })
    }

    return { success: true, advisories }
  } catch (error) {
    return { success: false, error: 'Failed to generate advisory' }
  }
}

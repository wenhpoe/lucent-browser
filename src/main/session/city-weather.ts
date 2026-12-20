interface LocationResult {
  results?: Array<{ latitude: number; longitude: number; name: string }>
}

interface Conditions {
  current?: { temperature_2m: number; weather_code: number }
}

function describe(code: number): string {
  if (code === 0) return '晴'
  if (code < 4) return '多云'
  if (code <= 48) return '雾'
  if (code >= 95) return '雷雨'
  if (code >= 85 || (code >= 71 && code <= 77)) return '雪'
  return '雨'
}

async function readWeather(city: string, request: typeof fetch): Promise<string> {
  const signal = AbortSignal.timeout(8000)
  const query = new URLSearchParams({ name: city, language: 'zh', count: '1' })
  const geo = await request('https://geocoding-api.open-meteo.com/v1/search?' + query, { signal })
  if (!geo.ok) throw Error('Geocoding failed')
  const match = (await geo.json() as LocationResult).results?.[0]
  if (!match || !Number.isFinite(match.latitude) || !Number.isFinite(match.longitude)) return '未找到城市'
  const coords = new URLSearchParams({ latitude: String(match.latitude), longitude: String(match.longitude),
    current: 'temperature_2m,weather_code' })
  const forecast = await request('https://api.open-meteo.com/v1/forecast?' + coords, { signal })
  if (!forecast.ok) throw Error('Forecast failed')
  const value = (await forecast.json() as Conditions).current
  if (!value || !Number.isFinite(value.temperature_2m) || !Number.isFinite(value.weather_code)) {
    throw Error('Missing current conditions')
  }
  return city + ' · ' + describe(value.weather_code) + ' ' + Math.round(value.temperature_2m) + '°C'
}

export function createWeatherLookup(request: typeof fetch = fetch) {
  let cached: { city: string; result: Promise<string>; until: number } | undefined
  return (raw: unknown): Promise<string> => {
    const city = typeof raw === 'string' ? raw.trim() : ''
    if (!city || city.length > 48) return Promise.resolve('请输入城市')
    if (cached?.city === city && cached.until > Date.now()) return cached.result
    const result = readWeather(city, request).catch(() => {
      if (cached?.result === result) cached.until = Date.now() + 60_000
      return '天气暂不可用'
    })
    cached = { city, result, until: Date.now() + 900_000 }
    return result
  }
}

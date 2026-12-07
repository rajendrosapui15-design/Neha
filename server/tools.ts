import os from 'node:os';

export interface WeatherResult {
  city: string;
  country: string;
  temperatureC: number;
  pressureHpa: number;
  humidityPercent: number;
  description: string;
}

export interface WikipediaResult {
  title: string;
  extract: string;
  url: string;
}

const WMO_DESCRIPTIONS: Record<number, string> = {
  0: 'clear sky',
  1: 'mainly clear',
  2: 'partly cloudy',
  3: 'overcast',
  45: 'fog',
  48: 'depositing rime fog',
  51: 'light drizzle',
  53: 'moderate drizzle',
  55: 'dense drizzle',
  61: 'slight rain',
  63: 'moderate rain',
  65: 'heavy rain',
  71: 'slight snow',
  73: 'moderate snow',
  75: 'heavy snow',
  80: 'slight rain showers',
  81: 'moderate rain showers',
  82: 'violent rain showers',
  95: 'thunderstorm',
};

export async function fetchWeatherForCity(rawCity: string): Promise<WeatherResult> {
  const cleanCity = rawCity.trim().replace(/[^a-zA-Z0-9\s,-]/g, '').slice(0, 60) || 'Kolkata';

  const geoUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
  geoUrl.searchParams.set('name', cleanCity);
  geoUrl.searchParams.set('count', '1');
  geoUrl.searchParams.set('language', 'en');
  geoUrl.searchParams.set('format', 'json');

  const geoRes = await fetch(geoUrl.toString(), { signal: AbortSignal.timeout(8000) });
  if (!geoRes.ok) {
    throw new Error('WEATHER_GEOCODE_FAILED');
  }
  const geoData = (await geoRes.json()) as {
    results?: Array<{
      name: string;
      country?: string;
      latitude: number;
      longitude: number;
    }>;
  };
  const place = geoData.results?.[0];
  if (!place) {
    throw new Error('CITY_NOT_FOUND');
  }

  const wxUrl = new URL('https://api.open-meteo.com/v1/forecast');
  wxUrl.searchParams.set('latitude', String(place.latitude));
  wxUrl.searchParams.set('longitude', String(place.longitude));
  wxUrl.searchParams.set('current', 'temperature_2m,relative_humidity_2m,surface_pressure,weather_code');

  const wxRes = await fetch(wxUrl.toString(), { signal: AbortSignal.timeout(8000) });
  if (!wxRes.ok) {
    throw new Error('WEATHER_FETCH_FAILED');
  }
  const wxData = (await wxRes.json()) as {
    current?: {
      temperature_2m?: number;
      relative_humidity_2m?: number;
      surface_pressure?: number;
      weather_code?: number;
    };
  };

  if (!wxData.current) {
    throw new Error('WEATHER_INCOMPLETE');
  }

  const code = wxData.current.weather_code ?? 0;
  return {
    city: place.name,
    country: place.country || '',
    temperatureC: Number((wxData.current.temperature_2m ?? 0).toFixed(2)),
    pressureHpa: Math.round(wxData.current.surface_pressure ?? 1013),
    humidityPercent: Math.round(wxData.current.relative_humidity_2m ?? 0),
    description: WMO_DESCRIPTIONS[code] ?? 'clear conditions',
  };
}

export async function fetchWikipediaSummary(rawTopic: string): Promise<WikipediaResult> {
  const cleanTopic = rawTopic.trim().slice(0, 120);
  if (!cleanTopic) {
    throw new Error('EMPTY_TOPIC');
  }

  const slug = encodeURIComponent(cleanTopic.replace(/\s+/g, '_'));
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'neha-ai-assistant/1.0',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(8000),
  });

  if (res.status === 404) {
    throw new Error('WIKIPEDIA_NOT_FOUND');
  }
  if (!res.ok) {
    throw new Error('WIKIPEDIA_UNAVAILABLE');
  }

  const data = (await res.json()) as {
    type?: string;
    title?: string;
    extract?: string;
    content_urls?: { desktop?: { page?: string } };
  };

  if (data.type === 'disambiguation') {
    throw new Error('WIKIPEDIA_DISAMBIGUATION');
  }

  const fullExtract = (data.extract || '').trim();
  const sentences = fullExtract.match(/[^.!?]+[.!?]+/g) ?? [];
  const concise = sentences.slice(0, 2).join(' ').trim() || fullExtract;

  return {
    title: data.title || cleanTopic,
    extract: concise || 'No summary text available for this topic.',
    url: data.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${slug}`,
  };
}

export interface NewsHeadline {
  title: string;
  link: string;
  pubDate: string;
}

export async function fetchTopNews(): Promise<NewsHeadline[]> {
  const url = 'https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en';
  const res = await fetch(url, {
    headers: { 'User-Agent': 'neha-ai-assistant/1.0' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    throw new Error('NEWS_UNAVAILABLE');
  }
  const xml = await res.text();
  const items: NewsHeadline[] = [];
  const itemMatches = xml.matchAll(/<item>([\s\S]*?)<\/item>/g);
  for (const match of itemMatches) {
    if (items.length >= 5) break;
    const block = match[1] || '';
    const titleMatch = block.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
    const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
    const rawTitle = (titleMatch?.[1] || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim();
    const rawLink = (linkMatch?.[1] || '').trim();
    if (rawTitle && rawLink.startsWith('https://')) {
      items.push({
        title: rawTitle,
        link: rawLink,
        pubDate: (dateMatch?.[1] || '').trim(),
      });
    }
  }
  return items;
}

export interface SystemInfoResult {
  cpuPercent: number;
  memoryPercent: number;
  totalMemoryGb: number;
  freeMemoryGb: number;
  uptimeSeconds: number;
  platform: string;
}

export function getServerSystemInfo(): SystemInfoResult {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedPercent = totalMem > 0 ? Number((((totalMem - freeMem) / totalMem) * 100).toFixed(1)) : 0;
  const cpuCount = Math.max(1, os.cpus().length);
  const load1m = os.loadavg()[0] ?? 0;
  const cpuPercent = Math.min(100, Number(((load1m / cpuCount) * 100).toFixed(1)));

  return {
    cpuPercent,
    memoryPercent: usedPercent,
    totalMemoryGb: Number((totalMem / 1024 ** 3).toFixed(2)),
    freeMemoryGb: Number((freeMem / 1024 ** 3).toFixed(2)),
    uptimeSeconds: Math.floor(os.uptime()),
    platform: `${os.platform()} ${os.arch()}`,
  };
}


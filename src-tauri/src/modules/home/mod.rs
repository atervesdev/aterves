use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::core::db::now_unix;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CityWeatherDto {
    pub city: String,
    pub code: String,
    pub temperature_c: f64,
    pub apparent_temp_c: f64,
    pub humidity: i64,
    pub wind_kmh: f64,
    pub weather_code: i64,
    pub is_day: bool,
    pub temp_max_c: f64,
    pub temp_min_c: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeWeatherDto {
    pub jakarta: CityWeatherDto,
    pub tokyo: CityWeatherDto,
    pub fetched_at: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HomeCurrencyDto {
    pub base: String,
    pub usd: f64,
    pub jpy: f64,
    pub idr: f64,
    pub time_last_update_utc: String,
    pub fetched_at: i64,
}

#[derive(Debug, Deserialize)]
struct OpenMeteoResponse {
    current: OpenMeteoCurrent,
    daily: Option<OpenMeteoDaily>,
}

#[derive(Debug, Deserialize)]
struct OpenMeteoCurrent {
    temperature_2m: f64,
    relative_humidity_2m: f64,
    apparent_temperature: f64,
    is_day: i64,
    weather_code: i64,
    wind_speed_10m: f64,
}

#[derive(Debug, Deserialize)]
struct OpenMeteoDaily {
    temperature_2m_max: Vec<f64>,
    temperature_2m_min: Vec<f64>,
}

#[derive(Debug, Deserialize)]
struct ErApiResponse {
    result: Option<String>,
    time_last_update_utc: Option<String>,
    rates: std::collections::HashMap<String, f64>,
}

fn build_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .user_agent("Atelier/0.1.0")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))
}

async fn fetch_city_weather(
    client: &reqwest::Client,
    city: &str,
    code: &str,
    lat: f64,
    lon: f64,
    timezone: &str,
) -> Result<CityWeatherDto, String> {
    let url = format!(
        "https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone={timezone}&forecast_days=1"
    );

    let resp = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Weather request failed ({city}): {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Weather API error ({city}): HTTP {}", resp.status()));
    }

    let parsed: OpenMeteoResponse = resp
        .json()
        .await
        .map_err(|e| format!("Invalid weather JSON ({city}): {e}"))?;

    let temp_max_c = parsed
        .daily
        .as_ref()
        .and_then(|d| d.temperature_2m_max.first().copied())
        .unwrap_or(parsed.current.temperature_2m);
    let temp_min_c = parsed
        .daily
        .as_ref()
        .and_then(|d| d.temperature_2m_min.first().copied())
        .unwrap_or(parsed.current.temperature_2m);

    Ok(CityWeatherDto {
        city: city.to_string(),
        code: code.to_string(),
        temperature_c: parsed.current.temperature_2m,
        apparent_temp_c: parsed.current.apparent_temperature,
        humidity: parsed.current.relative_humidity_2m.round() as i64,
        wind_kmh: parsed.current.wind_speed_10m,
        weather_code: parsed.current.weather_code,
        is_day: parsed.current.is_day == 1,
        temp_max_c,
        temp_min_c,
    })
}

#[tauri::command]
pub async fn fetch_home_weather() -> Result<HomeWeatherDto, String> {
    let client = build_client()?;

    let (jkt_res, tyo_res) = tokio::join!(
        fetch_city_weather(&client, "Jakarta", "JKT", -6.2088, 106.8456, "Asia%2FJakarta"),
        fetch_city_weather(&client, "Tokyo", "TYO", 35.6762, 139.6503, "Asia%2FTokyo")
    );

    Ok(HomeWeatherDto {
        jakarta: jkt_res?,
        tokyo: tyo_res?,
        fetched_at: now_unix(),
    })
}

#[tauri::command]
pub async fn fetch_home_currency() -> Result<HomeCurrencyDto, String> {
    let client = build_client()?;

    let resp = client
        .get("https://open.er-api.com/v6/latest/USD")
        .send()
        .await
        .map_err(|e| format!("Currency request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Currency API error: HTTP {}", resp.status()));
    }

    let parsed: ErApiResponse = resp
        .json()
        .await
        .map_err(|e| format!("Invalid currency JSON: {e}"))?;

    if parsed.result.as_deref() == Some("error") {
        return Err("Currency provider returned an error".to_string());
    }

    let jpy = parsed
        .rates
        .get("JPY")
        .copied()
        .ok_or_else(|| "Missing JPY rate".to_string())?;
    let idr = parsed
        .rates
        .get("IDR")
        .copied()
        .ok_or_else(|| "Missing IDR rate".to_string())?;

    Ok(HomeCurrencyDto {
        base: "USD".to_string(),
        usd: 1.0,
        jpy,
        idr,
        time_last_update_utc: parsed.time_last_update_utc.unwrap_or_default(),
        fetched_at: now_unix(),
    })
}

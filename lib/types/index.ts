export type AqiCategory =
  | 'good'
  | 'satisfactory'
  | 'moderate'
  | 'poor'
  | 'very-poor'
  | 'severe'
  | 'insufficient-data';

export type DataSourceLabel = 'observed' | 'forecast' | 'stale' | 'unavailable';

export interface PollutantReading {
  name:  string;
  value: number;
  unit:  string;
}

export interface AqiReading {
  /** CPCB numeric AQI; null when observations are unavailable or data is insufficient */
  aqi:          number | null;
  category:     AqiCategory;
  location:     string;
  stationName:  string;
  stationId:    string;
  coordinates:  { lat: number; lng: number };
  pollutants:   PollutantReading[];
  observedAt:   string;
  fetchedAt:    string;
  source:       string;
  dataLabel:    DataSourceLabel;
}

export interface AqiTrendPoint {
  date: string;
  aqi:  number;
  pm25: number;
}

export type RecommendationCategory =
  | 'outdoor-activity'
  | 'commute'
  | 'indoor-air'
  | 'health'
  | 'sustainable';

export type FeedbackStatus = 'helpful' | 'not-helpful' | 'followed' | 'skipped' | null;

export interface Recommendation {
  id:          string;
  title:       string;
  description: string;
  category:    RecommendationCategory;
  priority:    'high' | 'medium' | 'low';
  evidence:    string;
  caveats?:    string;
  feedback:    FeedbackStatus;
}

export type AqiCategoryInfo = {
  label:  string;
  hex:    string;
  bg:     string;  // rgba string for backgrounds
  border: string;  // rgba string for borders
};

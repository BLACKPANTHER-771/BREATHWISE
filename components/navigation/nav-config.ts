export interface NavLink {
  label: string
  href: string
  icon: string
  description: string
}

export interface NavSection {
  title: string
  links: NavLink[]
}

export interface NavItem {
  key: string
  label: string
  href: string
  icon: string
  sections: NavSection[]
}

export const NAV_ITEMS: NavItem[] = [
  {
    key: 'home-overview',
    label: 'Home',
    href: '/',
    icon: 'Compass',
    sections: [
      {
        title: 'Platform Overview',
        links: [
          { label: 'Welcome Experience', href: '/#welcome', icon: 'Compass', description: 'Editorial vision & air philosophy' },
          { label: "Today's Air Snapshot", href: '/#today-snapshot', icon: 'Wind', description: 'Live AQI overview & conditions' },
          { label: 'Explore Network', href: '/#explore-preview', icon: 'Map', description: 'Delhi-NCR station map highlights' },
        ],
      },
      {
        title: 'Intelligent Living',
        links: [
          { label: 'Your Day Exposure', href: '/#day-preview', icon: 'CalendarDays', description: 'Timeline & routine adaptation' },
          { label: 'Indoor Environment', href: '/#indoor-preview', icon: 'Home', description: 'Room-by-room air purification' },
          { label: 'Impact Ledger', href: '/#impact-preview', icon: 'Leaf', description: 'Personal & community reductions' },
        ],
      },
    ],
  },
  {
    key: 'today',
    label: 'Today',
    href: '/today',
    icon: 'Sun',
    sections: [
      {
        title: 'Overview',
        links: [
          { label: 'Personal AQI', href: '/today', icon: 'Wind', description: 'Live local air quality & exposure' },
          { label: 'Health Alerts', href: '/today#alerts', icon: 'Bell', description: 'Medical advisories & risk level' },
          { label: 'AI Recommendations', href: '/today#recs', icon: 'Sparkles', description: "Today's personalized actions" },
        ],
      },
      {
        title: 'Daily Context',
        links: [
          { label: '7-Day Trend', href: '/today#trend', icon: 'TrendingUp', description: 'Recent AQI and PM2.5 trajectory' },
          { label: 'Station Readings', href: '/today#pollutants', icon: 'Radio', description: 'Multi-pollutant breakdown' },
        ],
      },
    ],
  },
  {
    key: 'air',
    label: 'Air',
    href: '/air',
    icon: 'BarChart2',
    sections: [
      {
        title: 'Live Data',
        links: [
          { label: 'Live AQI Map', href: '/air', icon: 'Map', description: 'Nearby stations & realtime AQI' },
          { label: 'Station Browser', href: '/air#stations', icon: 'Radio', description: 'Browse Delhi NCR monitoring stations' },
        ],
      },
      {
        title: 'Historical',
        links: [
          { label: 'Trend Charts', href: '/air#trends', icon: 'TrendingUp', description: '7-day, 30-day & yearly trends' },
          { label: 'Data Sources', href: '/air#sources', icon: 'Database', description: 'OpenAQ v3 & CPCB attribution' },
        ],
      },
    ],
  },
  {
    key: 'my-day',
    label: 'My Day',
    href: '/my-day',
    icon: 'Calendar',
    sections: [
      {
        title: 'Planning',
        links: [
          { label: 'Daily Planner', href: '/my-day', icon: 'CalendarDays', description: 'Air-aware schedule for today' },
          { label: 'Commute Options', href: '/my-day#commute', icon: 'Train', description: 'Lower-exposure travel routes' },
          { label: 'Exercise Windows', href: '/my-day#exercise', icon: 'Dumbbell', description: 'Safe workout hours & locations' },
        ],
      },
      {
        title: 'Adaptive Tools',
        links: [
          { label: 'What-If Planner', href: '/my-day#whatif', icon: 'HelpCircle', description: 'Explore unavoidable schedules' },
          { label: 'Air Assistant', href: '/my-day#assistant', icon: 'Bot', description: 'Ask BreatheWise anything' },
        ],
      },
    ],
  },
  {
    key: 'my-home',
    label: 'MyHome',
    href: '/my-home',
    icon: 'Home',
    sections: [
      {
        title: 'Indoor Intelligence',
        links: [
          { label: 'Indoor Audit', href: '/my-home', icon: 'ScanLine', description: 'Assess home air quality & leakages' },
          { label: 'Room Profiles', href: '/my-home#rooms', icon: 'Layers', description: 'Per-room air quality tracking' },
          { label: 'Household Members', href: '/my-home#household', icon: 'Users', description: 'Family health vulnerability profiles' },
        ],
      },
      {
        title: 'Equipment & Tips',
        links: [
          { label: 'Purifier Guide', href: '/my-home#purifier', icon: 'Wind', description: 'HEPA / CADR sizing & budget calculator' },
          { label: 'Ventilation Windows', href: '/my-home#ventilation', icon: 'AirVent', description: 'When & how to ventilate safely' },
        ],
      },
    ],
  },
  {
    key: 'impact',
    label: 'Impact',
    href: '/impact',
    icon: 'Leaf',
    sections: [
      {
        title: 'Your Actions',
        links: [
          { label: 'Action History', href: '/impact', icon: 'ClipboardList', description: 'Completed clean-air actions' },
          { label: 'Impact Ledger', href: '/impact#ledger', icon: 'BookOpen', description: 'Exposure outcomes with assumptions' },
          { label: 'Weekly Report', href: '/impact#report', icon: 'FileText', description: 'Personalized weekly air reduction' },
        ],
      },
      {
        title: 'Community',
        links: [
          { label: 'Community Challenges', href: '/impact#challenges', icon: 'Trophy', description: 'Join neighbourhood clean air goals' },
          { label: 'Neighbourhood Trends', href: '/impact#community', icon: 'Users', description: 'Aggregated local pollution trends' },
        ],
      },
    ],
  },
]

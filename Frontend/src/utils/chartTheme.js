export const chartTheme = {
  text: '#475569',
  textStrong: '#0f172a',
  grid: '#64748b',
  border: '#64748b',
  tooltipBackground: '#0f172a',
  tooltipText: '#ffffff',
  colors: {
    placementReady: '#16a34a',
    almostReady: '#d97706',
    needsImprovement: '#dc2626',
    notEvaluated: '#94a3b8',
    teal: '#0d9488',
    indigo: '#4f46e5',
  },
};

export const chartTextContrastPairs = [
  ['Axis and legend text', chartTheme.text, '#ffffff'],
  ['Chart title text', chartTheme.textStrong, '#ffffff'],
  ['Tooltip text', chartTheme.tooltipText, chartTheme.tooltipBackground],
  ['Axis grid lines', chartTheme.grid, '#ffffff'],
];

export const chartAxisOptions = {
  ticks: { color: chartTheme.text },
  grid: { color: chartTheme.grid },
  border: { color: chartTheme.border },
};

export const chartRadarOptions = {
  ticks: { color: chartTheme.text, backdropColor: 'transparent' },
  grid: { color: chartTheme.grid },
  angleLines: { color: chartTheme.grid },
  pointLabels: { color: chartTheme.text, font: { size: 12 } },
};

export const applyChartTheme = (ChartJS) => {
  ChartJS.defaults.color = chartTheme.text;
  ChartJS.defaults.font.family = 'Inter, ui-sans-serif, system-ui, sans-serif';
  ChartJS.defaults.scale.ticks.color = chartTheme.text;
  ChartJS.defaults.scale.grid.color = chartTheme.grid;
  ChartJS.defaults.scale.border.color = chartTheme.border;
  ChartJS.defaults.scales.radialLinear = {
    ...ChartJS.defaults.scales.radialLinear,
    ticks: { ...ChartJS.defaults.scales.radialLinear?.ticks, color: chartTheme.text, backdropColor: 'transparent' },
    grid: { ...ChartJS.defaults.scales.radialLinear?.grid, color: chartTheme.grid },
    angleLines: { ...ChartJS.defaults.scales.radialLinear?.angleLines, color: chartTheme.grid },
    pointLabels: { ...ChartJS.defaults.scales.radialLinear?.pointLabels, color: chartTheme.text },
  };
  ChartJS.defaults.plugins = {
    ...ChartJS.defaults.plugins,
    legend: {
      ...ChartJS.defaults.plugins.legend,
      labels: { ...ChartJS.defaults.plugins.legend?.labels, color: chartTheme.text },
    },
    tooltip: {
      ...ChartJS.defaults.plugins.tooltip,
      backgroundColor: chartTheme.tooltipBackground,
      titleColor: chartTheme.tooltipText,
      bodyColor: chartTheme.tooltipText,
      borderColor: chartTheme.grid,
      borderWidth: 1,
    },
  };
};

export const readinessThresholds = {
  placementReady: 75,
  almostReady: 55,
  departmentNeedsTraining: 60,
};

export const readinessLabel = (score) => {
  if (score === null || score === undefined || Number.isNaN(Number(score))) return 'Not Evaluated';
  if (Number(score) >= readinessThresholds.placementReady) return 'Placement Ready';
  if (Number(score) >= readinessThresholds.almostReady) return 'Almost Ready';
  return 'Needs Improvement';
};

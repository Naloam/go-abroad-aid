interface GpaScale {
  name: string;
  scale: { [key: string]: number };
}

export const gpaScales: GpaScale[] = [
  {
    name: "4.0标准制",
    scale: {
      "A+": 4.0, "A": 4.0, "A-": 3.7,
      "B+": 3.3, "B": 3.0, "B-": 2.7,
      "C+": 2.3, "C": 2.0, "C-": 1.7,
      "D+": 1.3, "D": 1.0, "F": 0.0
    }
  },
  {
    name: "百分制转4.0",
    scale: {
      "90-100": 4.0, "85-89": 3.7, "82-84": 3.3,
      "78-81": 3.0, "75-77": 2.7, "72-74": 2.3,
      "68-71": 2.0, "64-67": 1.7, "60-63": 1.0, "0-59": 0.0
    }
  }
];

export const parseGpaPoints = (input: string, scaleName: string): number | null => {
  const grade = input.trim();
  const scale = gpaScales.find((entry) => entry.name === scaleName)?.scale;
  if (!scale || !grade) return null;

  if (/^\d+(?:\.\d+)?$/.test(grade)) {
    const value = Number(grade);
    if (value > 100) return null;

    // Keep the existing numeric bands for both scale choices.
    const bands = gpaScales[1].scale;
    for (const [label, points] of Object.entries(bands)) {
      if (value >= Number(label.split("-")[0])) return points;
    }
    return null;
  }

  const letter = grade.toUpperCase();
  return scaleName === gpaScales[0].name && Object.prototype.hasOwnProperty.call(scale, letter)
    ? scale[letter]
    : null;
};

export const parseGpaCredits = (input: string): number | null => {
  const credits = input.trim();
  if (!/^(?:\d+\.?\d*|\.\d+)$/.test(credits)) return null;
  const value = Number(credits);
  return Number.isFinite(value) ? value : null;
};

// An absent denominator is not a failing grade. Zero-credit courses still
// contribute to the separately labelled unweighted average.
export function calculateGpaStats(grades: Array<{ parsedCredits: number; gpaPoints: number }>) {
  const totalCredits = grades.reduce((sum, grade) => sum + grade.parsedCredits, 0);
  if (!Number.isFinite(totalCredits) || grades.some(grade =>
    !Number.isFinite(grade.parsedCredits) || grade.parsedCredits < 0 ||
    !Number.isFinite(grade.gpaPoints) || grade.gpaPoints < 0 || grade.gpaPoints > 4)) return null;
  const weighted = totalCredits > 0
    ? grades.reduce((sum, grade) => sum + grade.gpaPoints * (grade.parsedCredits / totalCredits), 0)
    : null;
  const unweighted = grades.length
    ? grades.reduce((sum, grade) => sum + grade.gpaPoints, 0) / grades.length
    : null;
  return {
    totalCredits,
    weightedGPA: weighted === null ? null : Number(weighted.toFixed(2)),
    unweightedGPA: unweighted === null ? null : Number(unweighted.toFixed(2)),
  };
}

const sectorEntries = (classification) => {
  if (Array.isArray(classification)) {
    return classification.map((entry) => {
      const sector = entry?.sector ?? entry?.key ?? entry?.id ?? entry?.name;
      if (typeof sector !== "string" || !Array.isArray(entry?.categories)) {
        throw new Error("Frontend classification array entries must include a sector and categories array.");
      }
      return [sector, entry.categories];
    });
  }

  if (classification && typeof classification === "object") {
    return Object.entries(classification);
  }

  throw new Error("Classification must be an object keyed by sector or an array of sectors.");
};

export const normalizeClassification = (classification) => Object.fromEntries(
  sectorEntries(classification)
    .map(([sector, categories]) => {
      if (typeof sector !== "string" || !Array.isArray(categories)) {
        throw new Error("Each classification sector must have a categories array.");
      }
      return [
        sector.trim().toLowerCase(),
        categories.map(({ name, subcategories }) => ({ name, subcategories })),
      ];
    })
    .sort(([left], [right]) => left.localeCompare(right))
);

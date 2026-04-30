(() => {
  const STORAGE_KEY = "dapoxplain-projects-v1";
  const FALLBACK_IMAGE = "assets/hero.jpg";
  const IMAGE_OPTIONS = [
    "assets/hero.jpg",
    "assets/site-images/agent-keys-01.jpg",
    "assets/site-images/bedroom-01.jpg",
    "assets/site-images/bedroom-02.jpg",
    "assets/site-images/client-agreement-01.jpg",
    "assets/site-images/client-tour-01.jpg",
    "assets/site-images/exterior-01.jpg",
    "assets/site-images/exterior-02.jpg",
    "assets/site-images/exterior-03.jpg",
    "assets/site-images/keys-01.jpg",
    "assets/site-images/kitchen-01.jpg",
    "assets/site-images/living-room-01.jpg",
    "assets/site-images/villa-01.jpg",
  ];

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function slugify(value) {
    return String(value || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function safeTrim(value) {
    return String(value || "").trim();
  }

  function normalizeMetrics(metrics) {
    return (Array.isArray(metrics) ? metrics : [])
      .map((metric) => ({
        label: safeTrim(metric.label),
        value: safeTrim(metric.value),
      }))
      .filter((metric) => metric.label && metric.value);
  }

  function normalizeHighlights(highlights) {
    return (Array.isArray(highlights) ? highlights : [])
      .map((highlight) => ({
        title: safeTrim(highlight.title),
        text: safeTrim(highlight.text),
      }))
      .filter((highlight) => highlight.title && highlight.text);
  }

  function normalizeUnits(units) {
    return (Array.isArray(units) ? units : [])
      .map((unit) => ({
        type: safeTrim(unit.type),
        price: safeTrim(unit.price),
        status: safeTrim(unit.status),
        bedroom: safeTrim(unit.bedroom),
      }))
      .filter((unit) => unit.type || unit.price || unit.status || unit.bedroom);
  }

  function normalizeProject(project, index, brand) {
    const fallbackName = `Project ${index + 1}`;
    const name = safeTrim(project.name) || fallbackName;
    const fallbackImage = safeTrim(brand.heroImagePath) || FALLBACK_IMAGE;

    return {
      slug: slugify(project.slug || name || fallbackName) || `project-${index + 1}`,
      name,
      imagePath: safeTrim(project.imagePath) || fallbackImage,
      city: safeTrim(project.city) || "Lagos",
      location: safeTrim(project.location),
      price: safeTrim(project.price),
      status: safeTrim(project.status) || "Now Selling",
      badge: safeTrim(project.badge) || "Premium Property",
      theme: safeTrim(project.theme) || "coast",
      summary: safeTrim(project.summary),
      description: safeTrim(project.description),
      metrics: normalizeMetrics(project.metrics),
      amenities: (Array.isArray(project.amenities) ? project.amenities : [])
        .map(safeTrim)
        .filter(Boolean),
      highlights: normalizeHighlights(project.highlights),
      units: normalizeUnits(project.units),
    };
  }

  function normalizeProjects(projects, brand) {
    return (Array.isArray(projects) ? projects : []).map((project, index) =>
      normalizeProject(project, index, brand)
    );
  }

  function getProjects(defaultProjects, brand) {
    const normalizedDefaults = normalizeProjects(defaultProjects, brand);

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return clone(normalizedDefaults);
      }

      const parsed = JSON.parse(raw);
      const normalizedStored = normalizeProjects(parsed, brand);
      return normalizedStored.length ? normalizedStored : clone(normalizedDefaults);
    } catch (error) {
      return clone(normalizedDefaults);
    }
  }

  function saveProjects(projects, brand) {
    const normalized = normalizeProjects(projects, brand);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    return clone(normalized);
  }

  function resetProjects() {
    window.localStorage.removeItem(STORAGE_KEY);
  }

  window.projectStore = {
    storageKey: STORAGE_KEY,
    imageOptions: IMAGE_OPTIONS,
    clone,
    slugify,
    getProjects,
    saveProjects,
    resetProjects,
  };
})();

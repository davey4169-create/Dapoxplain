(() => {
  const data = window.siteData || {};
  const store = window.projectStore;

  if (!store) {
    return;
  }

  const brand = data.brand || {};
  const defaultProjects = store.clone(data.projects || []);
  const useApi =
    window.location.protocol === "http:" || window.location.protocol === "https:";
  const nextLoginTarget = encodeURIComponent("admin.html");
  let projects = [];
  let activeIndex = null;

  const themeOptions = [
    "coast",
    "grid",
    "horizon",
    "tower",
    "garden",
    "ridge",
    "villa",
    "loft",
    "exchange",
  ];

  const form = document.querySelector("[data-admin-form]");
  const list = document.querySelector("[data-project-list]");
  const note = document.querySelector("[data-admin-note]");
  const previewLink = document.querySelector("[data-preview-project]");
  const formHeading = document.querySelector("[data-form-heading]");
  const imageOptions = document.querySelector("#image-options");
  const newProjectButton = document.querySelector("[data-new-project]");
  const clearFormButton = document.querySelector("[data-clear-form]");
  const deleteCurrentButton = document.querySelector("[data-delete-current]");
  const resetDefaultsButton = document.querySelector("[data-reset-defaults]");
  const uploadImageButton = document.querySelector("[data-upload-image]");
  const uploadPathBadge = document.querySelector("[data-upload-path]");
  const imageUploadInput = document.querySelector("#admin-image-upload");
  const logoutButtons = [...document.querySelectorAll("[data-logout]")];

  if (
    !form ||
    !list ||
    !note ||
    !previewLink ||
    !formHeading ||
    !imageOptions ||
    !uploadImageButton ||
    !uploadPathBadge ||
    !imageUploadInput ||
    !logoutButtons.length
  ) {
    return;
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function setNote(message, isError = false) {
    note.textContent = message || "";
    note.classList.toggle("is-error", isError);
  }

  function setUploadPath(message, isError = false) {
    uploadPathBadge.textContent = message || "";
    uploadPathBadge.style.background = isError ? "#ffe5e5" : "";
    uploadPathBadge.style.color = isError ? "#b02b2b" : "";
  }

  function parseLineList(text) {
    return String(text || "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }

  function formatMetrics(metrics) {
    return (metrics || []).map((metric) => `${metric.label} | ${metric.value}`).join("\n");
  }

  function formatHighlights(highlights) {
    return (highlights || [])
      .map((highlight) => `${highlight.title} | ${highlight.text}`)
      .join("\n");
  }

  function formatUnits(units) {
    return (units || [])
      .map(
        (unit) =>
          `${unit.type} | ${unit.price} | ${unit.status} | ${unit.bedroom}`
      )
      .join("\n");
  }

  function parseMetrics(text) {
    return parseLineList(text)
      .map((line) => {
        const [label, value] = line.split("|").map((part) => part.trim());
        return { label: label || "", value: value || "" };
      })
      .filter((metric) => metric.label && metric.value);
  }

  function parseHighlights(text) {
    return parseLineList(text)
      .map((line) => {
        const parts = line.split("|");
        return {
          title: (parts[0] || "").trim(),
          text: parts.slice(1).join("|").trim(),
        };
      })
      .filter((highlight) => highlight.title && highlight.text);
  }

  function parseUnits(text) {
    return parseLineList(text)
      .map((line) => {
        const parts = line.split("|").map((part) => part.trim());
        return {
          type: parts[0] || "",
          price: parts[1] || "",
          status: parts[2] || "",
          bedroom: parts[3] || "",
        };
      })
      .filter((unit) => unit.type || unit.price || unit.status || unit.bedroom);
  }

  function updateStats() {
    const cityCount = new Set(projects.map((project) => project.city).filter(Boolean))
      .size;

    document.querySelectorAll("[data-project-count]").forEach((node) => {
      node.textContent = String(projects.length);
    });

    document.querySelectorAll("[data-city-count]").forEach((node) => {
      node.textContent = String(cityCount);
    });
  }

  function syncPreviewLink(slug) {
    const safeSlug = store.slugify(slug);
    if (safeSlug) {
      previewLink.href = `project.html?slug=${encodeURIComponent(safeSlug)}`;
      previewLink.style.visibility = "visible";
    } else {
      previewLink.href = "#";
      previewLink.style.visibility = "hidden";
    }
  }

  function renderImageOptions(paths) {
    imageOptions.innerHTML = (paths || [])
      .map((path) => `<option value="${escapeHtml(path)}"></option>`)
      .join("");
  }

  function renderProjectList() {
    if (!projects.length) {
      list.innerHTML =
        '<div class="empty-state">There are no projects yet. Use the form to create the first one.</div>';
      return;
    }

    list.innerHTML = projects
      .map((project, index) => {
        const isActive = activeIndex === index ? " is-active" : "";
        const identifier = project.id ?? project.slug ?? index;

        return `
          <article class="admin-project-card${isActive}">
            <img class="admin-project-thumb" src="${escapeHtml(
              project.imagePath || brand.heroImagePath || "assets/hero.jpg"
            )}" alt="${escapeHtml(project.name)}" loading="lazy" decoding="async" />
            <div class="admin-project-meta">
              <h3>${escapeHtml(project.name)}</h3>
              <p>${escapeHtml(project.location || "No location added yet")}</p>
              <div class="admin-project-tags">
                <span>${escapeHtml(project.city || "City")}</span>
                <span>${escapeHtml(project.status || "Status")}</span>
                <span>${escapeHtml(project.price || "Price pending")}</span>
              </div>
            </div>
            <div class="admin-project-actions">
              <button class="button button--ghost" type="button" data-action="edit" data-identifier="${escapeHtml(
                String(identifier)
              )}" data-index="${index}">Edit</button>
              <a class="button button--ghost" href="project.html?slug=${encodeURIComponent(
                project.slug
              )}" target="_blank" rel="noreferrer">View</a>
              <button class="button button--danger" type="button" data-action="delete" data-identifier="${escapeHtml(
                String(identifier)
              )}" data-index="${index}">Delete</button>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function clearForm() {
    activeIndex = null;
    form.reset();
    form.elements.project_id.value = "";
    form.elements.edit_index.value = "";
    form.elements.theme.value = themeOptions[0];
    formHeading.textContent = "Create or update a project";
    syncPreviewLink("");
    renderProjectList();
    setUploadPath("Use an existing path or upload a new image");
  }

  function fillForm(project, index) {
    activeIndex = index;
    form.elements.project_id.value = project.id ? String(project.id) : "";
    form.elements.edit_index.value = String(index);
    form.elements.name.value = project.name || "";
    form.elements.slug.value = project.slug || "";
    form.elements.city.value = project.city || "";
    form.elements.location.value = project.location || "";
    form.elements.price.value = project.price || "";
    form.elements.status.value = project.status || "";
    form.elements.badge.value = project.badge || "";
    form.elements.theme.value = project.theme || themeOptions[0];
    form.elements.imagePath.value = project.imagePath || brand.heroImagePath || "";
    form.elements.summary.value = project.summary || "";
    form.elements.description.value = project.description || "";
    form.elements.metrics.value = formatMetrics(project.metrics);
    form.elements.amenities.value = (project.amenities || []).join("\n");
    form.elements.highlights.value = formatHighlights(project.highlights);
    form.elements.units.value = formatUnits(project.units);
    formHeading.textContent = `Editing ${project.name}`;
    syncPreviewLink(project.slug);
    renderProjectList();
    setUploadPath(project.imagePath || "Use an existing path or upload a new image");
  }

  function uniqueSlug(baseSlug, ignoreIndex = null) {
    const normalizedBase = store.slugify(baseSlug) || `project-${Date.now()}`;
    let candidate = normalizedBase;
    let counter = 2;

    while (
      projects.some(
        (project, index) => index !== ignoreIndex && project.slug === candidate
      )
    ) {
      candidate = `${normalizedBase}-${counter}`;
      counter += 1;
    }

    return candidate;
  }

  function buildProjectFromForm() {
    const formData = new FormData(form);
    const editIndexValue = formData.get("edit_index");
    const editIndex =
      editIndexValue === "" ? null : Number.parseInt(editIndexValue, 10);
    const name = String(formData.get("name") || "").trim();

    if (!name) {
      throw new Error("Project name is required.");
    }

    const slug = uniqueSlug(formData.get("slug") || name, editIndex);

    return {
      id: String(formData.get("project_id") || "").trim() || undefined,
      slug,
      name,
      city: String(formData.get("city") || "").trim() || "Lagos",
      location: String(formData.get("location") || "").trim(),
      price: String(formData.get("price") || "").trim(),
      status: String(formData.get("status") || "").trim() || "Now Selling",
      badge: String(formData.get("badge") || "").trim() || "Premium Property",
      theme: String(formData.get("theme") || "").trim() || themeOptions[0],
      imagePath:
        String(formData.get("imagePath") || "").trim() ||
        brand.heroImagePath ||
        "assets/hero.jpg",
      summary: String(formData.get("summary") || "").trim(),
      description: String(formData.get("description") || "").trim(),
      metrics: parseMetrics(formData.get("metrics")),
      amenities: parseLineList(formData.get("amenities")),
      highlights: parseHighlights(formData.get("highlights")),
      units: parseUnits(formData.get("units")),
    };
  }

  async function apiRequest(path, options = {}) {
    const response = await fetch(path, {
      credentials: "same-origin",
      ...options,
    });

    const isJson = response.headers.get("content-type")?.includes("application/json");
    const payload = isJson ? await response.json() : null;

    if (!response.ok) {
      const message = payload?.error || `Request failed with status ${response.status}.`;
      throw new Error(message);
    }

    return payload;
  }

  async function ensureAuthenticated() {
    if (!useApi) {
      setNote("Open the dashboard through the Node server to use secure login, uploads, and the shared database.", true);
      return false;
    }

    try {
      const payload = await apiRequest("/api/auth/session");
      if (!payload.authenticated) {
        window.location.href = `admin-login.html?next=${nextLoginTarget}`;
        return false;
      }
      return true;
    } catch (error) {
      setNote("Unable to reach the backend server. Start the Node server first.", true);
      return false;
    }
  }

  async function loadProjects() {
    if (useApi) {
      const payload = await apiRequest("/api/projects");
      return payload.projects || [];
    }

    return store.getProjects(defaultProjects, brand);
  }

  async function loadImageOptions() {
    if (useApi) {
      const payload = await apiRequest("/api/images");
      return payload.images || [];
    }

    return store.imageOptions || [];
  }

  async function createProject(project) {
    if (useApi) {
      const payload = await apiRequest("/api/projects", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(project),
      });
      return payload.project;
    }

    projects.unshift(project);
    projects = store.saveProjects(projects, brand);
    return projects[0];
  }

  async function updateProject(project) {
    if (useApi) {
      const projectId = project.id;
      const payload = await apiRequest(`/api/projects/${encodeURIComponent(projectId)}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(project),
      });
      return payload.project;
    }

    const index = Number.parseInt(form.elements.edit_index.value || "", 10);
    projects.splice(index, 1, project);
    projects = store.saveProjects(projects, brand);
    return projects[index];
  }

  async function removeProject(index) {
    const project = projects[index];
    if (!project) {
      return;
    }

    if (!window.confirm(`Delete "${project.name}" from the portfolio?`)) {
      return;
    }

    if (useApi) {
      await apiRequest(`/api/projects/${encodeURIComponent(project.id)}`, {
        method: "DELETE",
      });
      setNote(`${project.name} was removed from the portfolio.`);
      await refreshProjects();
      clearForm();
      return;
    }

    if (projects.length === 1) {
      setNote("At least one project must remain. Add another project before deleting this one.", true);
      return;
    }

    projects.splice(index, 1);
    projects = store.saveProjects(projects, brand);
    updateStats();
    renderProjectList();
    clearForm();
    setNote(`${project.name} was removed from the portfolio.`);
  }

  async function refreshProjects() {
    projects = await loadProjects();
    updateStats();
    renderProjectList();
  }

  async function uploadImage() {
    if (!useApi) {
      setNote("Image upload requires the Node backend. Open the dashboard through the local server.", true);
      return;
    }

    const file = imageUploadInput.files?.[0];
    if (!file) {
      setNote("Choose an image file first.", true);
      return;
    }

    const uploadData = new FormData();
    uploadData.append("image", file);

    try {
      const payload = await apiRequest("/api/uploads", {
        method: "POST",
        body: uploadData,
      });

      const imagePath = payload.imagePath;
      form.elements.imagePath.value = imagePath;
      setUploadPath(imagePath);
      renderImageOptions(await loadImageOptions());
      setNote("Image uploaded successfully.");
    } catch (error) {
      setNote(error.message || "Unable to upload the image.", true);
      setUploadPath("Upload failed", true);
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();

    try {
      const nextProject = buildProjectFromForm();
      const editIndexValue = form.elements.edit_index.value;
      const editIndex =
        editIndexValue === "" ? null : Number.parseInt(editIndexValue, 10);

      if (editIndex === null || Number.isNaN(editIndex)) {
        const savedProject = await createProject(nextProject);
        await refreshProjects();
        const savedIndex = projects.findIndex(
          (project) => String(project.id ?? project.slug) === String(savedProject.id ?? savedProject.slug)
        );
        fillForm(projects[savedIndex >= 0 ? savedIndex : 0], savedIndex >= 0 ? savedIndex : 0);
        setNote(`${savedProject.name} was added successfully.`);
        return;
      }

      const savedProject = await updateProject(nextProject);
      await refreshProjects();
      const savedIndex = projects.findIndex(
        (project) => String(project.id ?? project.slug) === String(savedProject.id ?? savedProject.slug)
      );
      fillForm(projects[savedIndex >= 0 ? savedIndex : editIndex], savedIndex >= 0 ? savedIndex : editIndex);
      setNote(`${savedProject.name} was updated successfully.`);
    } catch (error) {
      setNote(error.message || "Unable to save the project.", true);
    }
  });

  list.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) {
      return;
    }

    const index = Number.parseInt(button.dataset.index || "", 10);
    if (Number.isNaN(index)) {
      return;
    }

    if (button.dataset.action === "edit") {
      fillForm(projects[index], index);
      setNote(`Editing ${projects[index].name}.`);
      return;
    }

    if (button.dataset.action === "delete") {
      await removeProject(index);
    }
  });

  newProjectButton?.addEventListener("click", () => {
    clearForm();
    setNote("Ready to create a new project.");
  });

  clearFormButton?.addEventListener("click", () => {
    clearForm();
    setNote("Form cleared.");
  });

  deleteCurrentButton?.addEventListener("click", async () => {
    const editIndexValue = form.elements.edit_index.value;
    const editIndex =
      editIndexValue === "" ? null : Number.parseInt(editIndexValue, 10);

    if (editIndex === null || Number.isNaN(editIndex)) {
      setNote("Select an existing project first if you want to delete it.", true);
      return;
    }

    await removeProject(editIndex);
  });

  resetDefaultsButton?.addEventListener("click", async () => {
    if (!window.confirm("Reset the project portfolio back to the original default list?")) {
      return;
    }

    try {
      if (useApi) {
        await apiRequest("/api/admin/reset-projects", {
          method: "POST",
        });
        await refreshProjects();
      } else {
        store.resetProjects();
        await refreshProjects();
      }
      clearForm();
      setNote("The default project portfolio has been restored.");
    } catch (error) {
      setNote(error.message || "Unable to reset the default projects.", true);
    }
  });

  uploadImageButton?.addEventListener("click", async () => {
    await uploadImage();
  });

  logoutButtons.forEach((button) => {
    button.addEventListener("click", async () => {
      if (!useApi) {
        setNote("You are using the local fallback dashboard, so there is no backend session to close.");
        return;
      }

      try {
        await apiRequest("/api/auth/logout", {
          method: "POST",
        });
        window.location.href = "admin-login.html";
      } catch (error) {
        setNote(error.message || "Unable to log out.", true);
      }
    });
  });

  form.elements.name.addEventListener("input", () => {
    if (!form.elements.slug.value.trim()) {
      syncPreviewLink(store.slugify(form.elements.name.value));
    }
  });

  form.elements.slug.addEventListener("input", () => {
    syncPreviewLink(store.slugify(form.elements.slug.value || form.elements.name.value));
  });

  async function init() {
    const authenticated = await ensureAuthenticated();
    if (!authenticated && useApi) {
      return;
    }

    renderImageOptions(await loadImageOptions());
    await refreshProjects();
    clearForm();
  }

  init();
})();

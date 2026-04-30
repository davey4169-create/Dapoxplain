(() => {
  const data = window.siteData || {};
  const store = window.projectStore;
  const brand = data.brand || {};
  const defaultProjects = data.projects || [];
  const blogPosts = data.blogPosts || [];
  const faqs = data.faqs || [];
  const propertyTypes = data.propertyTypes || [];
  const currentYear = new Date().getFullYear();
  const useApi =
    window.location.protocol === "http:" || window.location.protocol === "https:";
  let projects = [];
  let projectGroups = {};

  function clone(value) {
    if (store?.clone) {
      return store.clone(value);
    }

    return JSON.parse(JSON.stringify(value));
  }

  function buildProjectGroups(projectItems) {
    return projectItems.reduce((accumulator, project) => {
      const key = project.city || "Other";
      if (!accumulator[key]) {
        accumulator[key] = [];
      }
      accumulator[key].push(project);
      return accumulator;
    }, {});
  }

  const socialMarkup = (brand.socials || [])
    .map(
      (social) =>
        `<a href="${social.href}" target="_blank" rel="noreferrer">${social.label}</a>`
    )
    .join("");
  const defaultProjectImage = brand.heroImagePath || "assets/hero.jpg";

  const brandIdentity = brand.logoPath
    ? `<img class="brand-mark__logo" src="${brand.logoPath}" alt="${brand.name || "Brand"} logo" />`
    : `
      <span class="brand-mark__glyph">D</span>
      <span class="brand-mark__text">
        <strong>${brand.shortName || ""}</strong>
        <small>${brand.name || ""}</small>
      </span>
    `;

  async function loadProjects() {
    if (useApi) {
      try {
        const response = await fetch("/api/projects", {
          headers: {
            Accept: "application/json",
          },
        });

        if (response.ok) {
          const payload = await response.json();
          const apiProjects = Array.isArray(payload)
            ? payload
            : Array.isArray(payload.projects)
            ? payload.projects
            : [];
          return clone(apiProjects);
        }
      } catch (error) {
        // Fall back to local/browser data when the API is unavailable.
      }
    }

    return store
      ? store.getProjects(defaultProjects, brand)
      : clone(defaultProjects);
  }

  function formatStatCount(value, pad = 0) {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
      return String(value ?? "");
    }

    return String(numericValue).padStart(pad, "0");
  }

  function injectSharedChrome() {
    const headerMarkup = `
      <header class="site-header">
        <div class="topbar">
          <div class="container topbar__inner">
            <div class="topbar__group">
              <a href="tel:${(brand.phone || "").replace(/\s+/g, "")}">${brand.phone || ""}</a>
              <a href="mailto:${brand.email || ""}">${brand.email || ""}</a>
            </div>
            <div class="topbar__group topbar__group--socials">
              ${socialMarkup}
            </div>
          </div>
        </div>
        <div class="navbar-wrap">
          <div class="container navbar">
            <a class="brand-mark" href="index.html" aria-label="${brand.name || "Brand"} home">
              ${brandIdentity}
            </a>
            <button class="menu-toggle" type="button" data-menu-toggle aria-expanded="false" aria-controls="site-menu">
              <span></span>
              <span></span>
            </button>
            <nav class="site-menu" id="site-menu" data-site-menu>
              <a href="index.html" data-nav="home">Home</a>
              <a href="about.html" data-nav="about">About</a>
              <div class="menu-dropdown" data-nav="projects">
                <a href="projects.html">Projects</a>
                <div class="menu-dropdown__panel">
                  ${Object.entries(projectGroups)
                    .map(
                      ([city, items]) => `
                        <div>
                          <p>${city} Projects</p>
                          ${items
                            .map(
                              (project) =>
                                `<a href="project.html?slug=${project.slug}">${project.name}</a>`
                            )
                            .join("")}
                        </div>
                      `
                    )
                    .join("")}
                </div>
              </div>
              <a href="blog.html" data-nav="blog">Blog</a>
              <a href="faq.html" data-nav="faq">FAQ</a>
              <a href="contact.html" data-nav="contact">Contact</a>
              <a class="button button--solid site-menu__cta" href="${brand.whatsapp || "#"}" target="_blank" rel="noreferrer">Send a Message</a>
            </nav>
          </div>
        </div>
      </header>
    `;

    const footerMarkup = `
      <footer class="site-footer">
        <div class="container">
          <section class="footer-cta">
            <div>
              <p class="section-tag">Live Better</p>
              <h2>Let Dapoxplain take you home.</h2>
              <p>From compact investment apartments to larger family residences, we shape homes that feel calm, premium, and practical.</p>
            </div>
            <a class="button button--solid" href="${brand.whatsapp || "#"}" target="_blank" rel="noreferrer">Chat on WhatsApp</a>
          </section>
          <div class="footer-grid">
            <div>
              <a class="brand-mark brand-mark--footer" href="index.html">
                ${brandIdentity}
              </a>
              <p class="footer-copy">
                Dapoxplain Housing Services delivers polished real estate opportunities in Lagos and Abuja with a sharp focus on functionality, location, and long-term value.
              </p>
            </div>
            <div>
              <p class="footer-title">Quick Links</p>
              <div class="footer-links">
                <a href="about.html">About</a>
                <a href="projects.html">Projects</a>
                <a href="blog.html">Blog</a>
                <a href="faq.html">FAQ</a>
                <a href="contact.html">Contact</a>
              </div>
            </div>
            <div>
              <p class="footer-title">Projects</p>
              <div class="footer-links">
                ${projects
                  .slice(0, 5)
                  .map(
                    (project) =>
                      `<a href="project.html?slug=${project.slug}">${project.name}</a>`
                  )
                  .join("")}
              </div>
            </div>
            <div>
              <p class="footer-title">Visit Us</p>
              <div class="footer-links footer-links--stacked">
                ${brand.offices
                  .map(
                    (office) => `
                      <span><strong>${office.city}:</strong> ${office.address}</span>
                    `
                  )
                  .join("")}
                <a href="tel:${(brand.phone || "").replace(/\s+/g, "")}">${brand.phone || ""}</a>
                <a href="mailto:${brand.email || ""}">${brand.email || ""}</a>
                <span>${brand.hours || ""}</span>
              </div>
            </div>
          </div>
          <div class="footer-bottom">
            <span>&copy; ${currentYear} ${brand.name || ""}. All rights reserved.</span>
            <div class="footer-links footer-links--inline">
              <a href="privacy.html">Privacy</a>
              <a href="terms.html">Terms</a>
            </div>
          </div>
        </div>
      </footer>
    `;

    document.querySelectorAll("[data-site-header]").forEach((node) => {
      node.innerHTML = headerMarkup;
    });

    document.querySelectorAll("[data-site-footer]").forEach((node) => {
      node.innerHTML = footerMarkup;
    });

    if (brand.whatsapp) {
      const existing = document.querySelector(".whatsapp-float");
      if (!existing) {
        document.body.insertAdjacentHTML(
          "beforeend",
          `
            <a class="whatsapp-float" href="${brand.whatsapp}" target="_blank" rel="noreferrer" aria-label="Chat with Dapoxplain on WhatsApp">
              <span class="whatsapp-float__bubble">WA</span>
              <span class="whatsapp-float__label">WhatsApp Us</span>
            </a>
          `
        );
      }
    }
  }

  function applyDynamicStats() {
    const projectCount = projects.length;
    const cityCount = Object.keys(projectGroups).length;

    document.querySelectorAll("[data-project-count]").forEach((node) => {
      const pad = Number(node.dataset.countPad || 0);
      node.textContent = formatStatCount(projectCount, pad);
    });

    document.querySelectorAll("[data-city-count]").forEach((node) => {
      const pad = Number(node.dataset.countPad || 0);
      node.textContent = formatStatCount(cityCount, pad);
    });
  }

  function activateNavigation() {
    const page = document.body.dataset.page;
    if (!page) {
      return;
    }

    document
      .querySelectorAll(`[data-nav="${page}"]`)
      .forEach((link) => link.classList.add("is-active"));
  }

  function bindMenu() {
    const toggle = document.querySelector("[data-menu-toggle]");
    const menu = document.querySelector("[data-site-menu]");

    if (!toggle || !menu) {
      return;
    }

    toggle.addEventListener("click", () => {
      const expanded = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!expanded));
      menu.classList.toggle("is-open");
      document.body.classList.toggle("menu-open");
    });
  }

  function projectVisual(project) {
    return `
      <div class="project-visual project-visual--photo">
        <img class="project-visual__image" src="${project.imagePath || defaultProjectImage}" alt="${project.name}" loading="lazy" decoding="async" />
        <span class="project-visual__badge">${project.badge}</span>
      </div>
    `;
  }

  function createProjectCard(project) {
    return `
      <article class="project-card" data-city="${project.city}">
        ${projectVisual(project)}
        <div class="project-card__body">
          <a class="project-card__action" href="project.html?slug=${project.slug}">Explore</a>
          <h3>${project.name}</h3>
          <p class="project-card__location">${project.location}</p>
          <div class="project-card__footer">
            <strong>${project.price}</strong>
            <span>${project.status}</span>
          </div>
        </div>
      </article>
    `;
  }

  function createBlogCard(post) {
    return `
      <article class="article-card">
        <img class="article-card__image" src="${post.imagePath || defaultProjectImage}" alt="${post.title}" loading="lazy" decoding="async" />
        <div class="article-card__body">
          <span class="article-card__pill">${post.category}</span>
          <h3>${post.title}</h3>
          <p>${post.excerpt}</p>
          <div class="article-card__footer">
            <span>${post.date}</span>
            <a href="blog.html">Read More</a>
          </div>
        </div>
      </article>
    `;
  }

  function renderHomeProjects() {
    const container = document.querySelector("[data-project-preview]");
    if (!container) {
      return;
    }

    if (!projects.length) {
      container.innerHTML =
        '<div class="empty-state">No projects are available right now. New projects added from the admin dashboard will appear here.</div>';
      return;
    }

    container.innerHTML = projects.slice(0, 10).map(createProjectCard).join("");
  }

  function renderPropertyTypes() {
    const container = document.querySelector("[data-property-types]");
    if (!container) {
      return;
    }

    container.innerHTML = propertyTypes
      .map(
        (type) => `
          <div class="type-card">
            <span>${type.slice(0, 2).toUpperCase()}</span>
            <h3>${type}</h3>
          </div>
        `
      )
      .join("");
  }

  function renderHomeBlog() {
    const container = document.querySelector("[data-blog-preview]");
    if (!container) {
      return;
    }

    container.innerHTML = blogPosts.slice(0, 3).map(createBlogCard).join("");
  }

  function bindProjectFilters() {
    const container = document.querySelector("[data-project-grid]");
    const controls = document.querySelector("[data-project-filters]");

    if (!container) {
      return;
    }

    if (!projects.length) {
      container.innerHTML =
        '<div class="empty-state">No projects are available right now. Add a project from the admin dashboard to populate this section.</div>';
      if (controls) {
        controls.style.display = "none";
      }
      return;
    }

    container.innerHTML = projects.map(createProjectCard).join("");

    if (!controls) {
      return;
    }

    controls.addEventListener("click", (event) => {
      const button = event.target.closest("[data-filter]");
      if (!button) {
        return;
      }

      const filter = button.dataset.filter;
      controls
        .querySelectorAll("[data-filter]")
        .forEach((item) => item.classList.remove("is-active"));
      button.classList.add("is-active");

      container.querySelectorAll(".project-card").forEach((card) => {
        const matches =
          filter === "All" || card.getAttribute("data-city") === filter;
        card.classList.toggle("is-hidden", !matches);
      });
    });
  }

  function renderBlogPage() {
    const container = document.querySelector("[data-blog-grid]");
    if (!container) {
      return;
    }

    container.innerHTML = blogPosts.map(createBlogCard).join("");
  }

  function renderFaqs() {
    const container = document.querySelector("[data-faq-list]");
    if (!container) {
      return;
    }

    container.innerHTML = faqs
      .map(
        (item, index) => `
          <details class="faq-item" ${index === 0 ? "open" : ""}>
            <summary>${item.question}</summary>
            <p>${item.answer}</p>
          </details>
        `
      )
      .join("");
  }

  function renderContactOffices() {
    const container = document.querySelector("[data-office-grid]");
    if (!container) {
      return;
    }

    container.innerHTML = (brand.offices || [])
      .map(
        (office) => `
          <article class="office-card">
            <p class="section-tag">${office.city}</p>
            <h3>${office.address}</h3>
            <a href="tel:${office.phone.replace(/\s+/g, "")}">${office.phone}</a>
            <a href="mailto:${office.email}">${office.email}</a>
          </article>
        `
      )
      .join("");
  }

  function renderProjectDetail() {
    const hero = document.querySelector("[data-project-hero]");
    if (!hero) {
      return;
    }

    if (!projects.length) {
      hero.innerHTML = `
        <div>
          <p class="section-tag">Projects</p>
          <h1>No projects available.</h1>
          <p class="hero-copy">Add a new project from the admin dashboard to populate this page.</p>
          <div class="hero-actions">
            <a class="button button--solid" href="admin.html">Open Admin Dashboard</a>
            <a class="button button--ghost" href="projects.html">Back to Projects</a>
          </div>
        </div>
      `;
      return;
    }

    const slug = new URLSearchParams(window.location.search).get("slug");
    const project = projects.find((item) => item.slug === slug) || projects[0];

    document.title = `${project.name} | ${brand.name}`;

    hero.innerHTML = `
      <div>
        <p class="section-tag">${project.badge}</p>
        <h1>${project.name}</h1>
        <p class="hero-copy">${project.description}</p>
        <div class="hero-actions">
          <a class="button button--solid" href="${brand.whatsapp}" target="_blank" rel="noreferrer">Schedule a Visit</a>
          <a class="button button--ghost" href="projects.html">See All Projects</a>
        </div>
      </div>
      <div class="project-visual project-visual--feature">
        <img class="project-visual__image" src="${project.imagePath || defaultProjectImage}" alt="${project.name}" loading="lazy" decoding="async" />
        <span class="project-visual__badge">${project.status}</span>
        <div class="project-visual__meta">
          <strong>${project.name}</strong>
          <p>${project.location}</p>
        </div>
      </div>
    `;

    const overview = document.querySelector("[data-project-overview]");
    if (overview) {
      overview.innerHTML = `
        <div class="info-card">
          <h2>Introducing ${project.name}</h2>
          <p>${project.description}</p>
          <ul class="amenity-list">
            ${project.amenities.map((item) => `<li>${item}</li>`).join("")}
          </ul>
        </div>
        <div class="stats-grid">
          ${project.metrics
            .map(
              (metric) => `
                <article class="stat-card">
                  <strong>${metric.value}</strong>
                  <span>${metric.label}</span>
                </article>
              `
            )
            .join("")}
        </div>
      `;
    }

    const highlights = document.querySelector("[data-project-highlights]");
    if (highlights) {
      highlights.innerHTML = project.highlights
        .map(
          (highlight) => `
            <article class="feature-card">
              <h3>${highlight.title}</h3>
              <p>${highlight.text}</p>
            </article>
          `
        )
        .join("");
    }

    const units = document.querySelector("[data-project-units]");
    if (units) {
      units.innerHTML = `
        <table class="units-table">
          <thead>
            <tr>
              <th>Unit Type</th>
              <th>Price</th>
              <th>Status</th>
              <th>Bedrooms</th>
            </tr>
          </thead>
          <tbody>
            ${project.units
              .map(
                (unit) => `
                  <tr>
                    <td>${unit.type}</td>
                    <td>${unit.price}</td>
                    <td>${unit.status}</td>
                    <td>${unit.bedroom}</td>
                  </tr>
                `
              )
              .join("")}
          </tbody>
        </table>
      `;
    }

    const related = document.querySelector("[data-related-projects]");
    if (related) {
      const relatedProjects = projects
        .filter((item) => item.slug !== project.slug)
        .slice(0, 3);
      related.innerHTML = relatedProjects.map(createProjectCard).join("");
    }
  }

  function bindForms() {
    document.querySelectorAll("[data-demo-form]").forEach((form) => {
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const note = form.querySelector("[data-form-note]");
        if (note) {
          note.textContent =
            "Thanks. Your message has been captured for this demo layout.";
        }
        form.reset();
      });
    });
  }

  async function init() {
    projects = await loadProjects();
    projectGroups = buildProjectGroups(projects);

    injectSharedChrome();
    activateNavigation();
    bindMenu();
    applyDynamicStats();
    renderHomeProjects();
    renderPropertyTypes();
    renderHomeBlog();
    bindProjectFilters();
    renderBlogPage();
    renderFaqs();
    renderContactOffices();
    renderProjectDetail();
    bindForms();
  }

  init();
})();

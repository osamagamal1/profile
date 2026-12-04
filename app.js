(function () {
  "use strict";

  const STORAGE_KEY = "pentest_portfolio_overrides_v1";

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadData() {
    const base = deepClone(window.PORTFOLIO_DATA || {});
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return base;
      const parsed = JSON.parse(saved);
      return {
        ...base,
        brand: { ...base.brand, ...(parsed.brand || {}) },
        profile: { ...base.profile, ...(parsed.profile || {}) },
        writeups: Array.isArray(parsed.writeups) ? parsed.writeups : base.writeups,
      };
    } catch {
      return base;
    }
  }

  function saveOverrides(data) {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          brand: data.brand,
          profile: data.profile,
          writeups: data.writeups,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  let data = loadData();
  let activeCategory = "All";
  let activeSeverity = "All";
  let searchQuery = "";
  let currentWriteup = null;

  // Helpers
  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let toastTimer = null;
  function showToast(msg) {
    const toast = $("toast");
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.hidden = true;
    }, 2600);
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} copied to clipboard`);
    } catch {
      showToast(`Could not copy ${label}`);
    }
  }

  function severityClass(sev) {
    const s = String(sev || "Info").toLowerCase();
    if (["critical", "high", "medium", "low", "info"].includes(s)) {
      return `sev-${s}`;
    }
    return "sev-info";
  }

  function slugify(str) {
    return String(str || "writeup")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || `writeup-${Date.now()}`;
  }

  // Safe lightweight Markdown -> HTML renderer
  function renderMarkdown(md) {
    const src = String(md || "").replace(/\r\n/g, "\n");
    const codeBlocks = [];

    // Extract fenced code blocks first
    const withPlaceholders = src.replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push({ lang: lang || "text", code: code.replace(/\n$/, "") });
      return `\n@@CODEBLOCK_${idx}@@\n`;
    });

    const lines = withPlaceholders.split("\n");
    const htmlParts = [];
    let listType = null;

    function closeList() {
      if (listType) {
        htmlParts.push(`</${listType}>`);
        listType = null;
      }
    }

    function formatInline(text) {
      let out = escapeHtml(text);
      // Inline code
      out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
      // Bold
      out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      // Italic
      out = out.replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>");
      // Links (only http/https/mailto)
      out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, (_, label, url) => {
        return `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
      });
      return out;
    }

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      const trimmed = line.trim();

      const codeMatch = trimmed.match(/^@@CODEBLOCK_(\d+)@@$/);
      if (codeMatch) {
        closeList();
        const block = codeBlocks[Number(codeMatch[1])];
        htmlParts.push(
          `<div class="code-block-wrap">
            <div class="code-block-bar">
              <span>${escapeHtml(block.lang)}</span>
              <button type="button" class="copy-code-btn" data-code-idx="${codeMatch[1]}">Copy</button>
            </div>
            <pre><code>${escapeHtml(block.code)}</code></pre>
          </div>`
        );
        continue;
      }

      if (!trimmed) {
        closeList();
        continue;
      }

      if (trimmed.startsWith("### ")) {
        closeList();
        htmlParts.push(`<h3>${formatInline(trimmed.slice(4))}</h3>`);
        continue;
      }

      if (trimmed.startsWith("## ")) {
        closeList();
        htmlParts.push(`<h2>${formatInline(trimmed.slice(3))}</h2>`);
        continue;
      }

      if (trimmed.startsWith("# ")) {
        closeList();
        htmlParts.push(`<h2>${formatInline(trimmed.slice(2))}</h2>`);
        continue;
      }

      const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
      if (ulMatch) {
        if (listType !== "ul") {
          closeList();
          listType = "ul";
          htmlParts.push("<ul>");
        }
        htmlParts.push(`<li>${formatInline(ulMatch[1])}</li>`);
        continue;
      }

      const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (listType !== "ol") {
          closeList();
          listType = "ol";
          htmlParts.push("<ol>");
        }
        htmlParts.push(`<li>${formatInline(olMatch[1])}</li>`);
        continue;
      }

      closeList();
      htmlParts.push(`<p>${formatInline(trimmed)}</p>`);
    }

    closeList();

    return {
      html: htmlParts.join("\n"),
      codeBlocks,
    };
  }

  // Renderers
  function renderProfileAndBrand() {
    const { brand, profile, stats, about, certifications, arsenal, methodology } = data;

    document.title = `${profile.handle} — ${profile.titleTop} Portfolio & Writeups`;
    $("brand-logo-text").textContent = brand.logoText || "CYBER";
    $("brand-logo-subtext").textContent = brand.logoSubtext || "OFFENSIVE SECURITY";
    $("nav-cta-btn").textContent = brand.navCtaLabel || "Contact Me";
    $("nav-cta-btn").setAttribute("href", brand.navCtaHref || "#contact");

    $("hero-availability").innerHTML = `<span class="pulse-dot"></span><span>${escapeHtml(
      profile.availability
    )}</span>`;
    $("hero-title-top").textContent = profile.titleTop;
    $("hero-title-highlight").textContent = profile.titleHighlight;
    $("hero-bio").textContent = profile.bio;
    $("hero-handle").textContent = profile.handle;
    $("footer-brand").textContent = `${profile.handle}${profile.fullName ? ` (${profile.fullName})` : ""}`;

    const avatarImg = $("hero-avatar");
    if (profile.avatarPath) {
      avatarImg.src = profile.avatarPath;
    }

    if (profile.primaryCta) {
      $("hero-primary-cta").textContent = profile.primaryCta.label;
      $("hero-primary-cta").href = profile.primaryCta.href;
    }
    if (profile.secondaryCta) {
      $("hero-secondary-cta").textContent = profile.secondaryCta.label;
      $("hero-secondary-cta").href = profile.secondaryCta.href;
    }

    // Stats bar
    $("stats-bar").innerHTML = (stats || [])
      .map(
        (item) => `
      <div class="stat-item">
        <span class="stat-value">${escapeHtml(item.value)}</span>
        <span class="stat-label">${escapeHtml(item.label)}</span>
      </div>`
      )
      .join("");

    // About section
    $("about-heading-top").textContent = about.headingTop;
    $("about-heading-highlight").textContent = about.headingHighlight;
    $("about-subtitle").textContent = about.subtitle;

    // 3 Info Pills
    const infoPills = [
      {
        label: profile.email,
        copy: profile.email,
        title: "Copy email address",
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/></svg>',
      },
      {
        label: profile.location,
        copy: profile.location,
        title: "Location",
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>',
      },
      {
        label: `PGP: ${profile.pgpFingerprint || "Available on request"}`,
        copy: profile.pgpFingerprint || "",
        title: "Copy PGP fingerprint",
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
      },
    ];

    $("info-pills").innerHTML = infoPills
      .map(
        (pill, idx) => `
      <button type="button" class="info-pill" data-copy-idx="${idx}" title="${escapeHtml(pill.title)}">
        ${pill.icon}
        <span>${escapeHtml(pill.label)}</span>
      </button>`
      )
      .join("");

    $("info-pills").querySelectorAll(".info-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.copyIdx);
        const item = infoPills[idx];
        if (item && item.copy) {
          copyText(item.copy, "Info");
        }
      });
    });

    // Capabilities cards
    const capIcons = [
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>',
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
      '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/></svg>',
    ];

    $("capabilities-grid").innerHTML = (about.highlights || [])
      .map(
        (cap, idx) => `
      <article class="glass-panel capability-card">
        <div class="cap-icon">${capIcons[idx % capIcons.length]}</div>
        <h3>${escapeHtml(cap.title)}</h3>
        <p>${escapeHtml(cap.description)}</p>
        <div class="tag-row">
          ${(cap.tags || []).map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}
        </div>
      </article>`
      )
      .join("");

    // Methodology
    $("methodology-list").innerHTML = (methodology || [])
      .map(
        (m) => `
      <div class="method-item">
        <span class="method-step">${escapeHtml(m.step)}</span>
        <div>
          <strong>${escapeHtml(m.title)}</strong>
          <p>${escapeHtml(m.detail)}</p>
        </div>
      </div>`
      )
      .join("");

    // Arsenal
    $("arsenal-tags").innerHTML = (arsenal || [])
      .map((tool) => `<span class="arsenal-chip">${escapeHtml(tool)}</span>`)
      .join("");

    // Certifications
    $("certs-grid").innerHTML = (certifications || [])
      .map(
        (cert) => `
      <article class="glass-panel cert-card">
        <span class="cert-code">${escapeHtml(cert.code)}</span>
        <p class="cert-name">${escapeHtml(cert.name)}</p>
        <div class="cert-meta">
          <span>${escapeHtml(cert.issuer)}</span>
          <span>&bull;</span>
          <span>${escapeHtml(cert.year)}</span>
        </div>
      </article>`
      )
      .join("");

    // Contact & Socials
    $("contact-email-btn").href = `mailto:${profile.email}`;
    $("socials-list").innerHTML = (profile.socials || [])
      .map(
        (s) => `
      <a class="social-item" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">
        <strong>${escapeHtml(s.name)}</strong>
        <span>Open &rarr;</span>
      </a>`
      )
      .join("");
  }

  function renderCategoryFilters() {
    const categories = ["All", ...new Set((data.writeups || []).map((w) => w.category))];
    if (!categories.includes(activeCategory)) activeCategory = "All";

    $("category-filters").innerHTML = categories
      .map(
        (cat) => `
      <button
        type="button"
        class="filter-pill ${cat === activeCategory ? "active" : ""}"
        data-category="${escapeHtml(cat)}"
        role="tab"
        aria-selected="${cat === activeCategory}"
      >
        ${escapeHtml(cat)}
      </button>`
      )
      .join("");

    $("category-filters").querySelectorAll(".filter-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCategory = btn.dataset.category;
        renderCategoryFilters();
        renderWriteups();
      });
    });
  }

  function renderWriteups() {
    const q = searchQuery.trim().toLowerCase();
    const list = (data.writeups || []).filter((w) => {
      const catMatch = activeCategory === "All" || w.category === activeCategory;
      const sevMatch =
        activeSeverity === "All" || String(w.severity).toLowerCase() === activeSeverity.toLowerCase();
      if (!catMatch || !sevMatch) return false;
      if (!q) return true;

      const haystack = [w.title, w.category, w.target, w.summary, ...(w.tags || []), w.content]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    const grid = $("writeups-grid");
    const empty = $("writeups-empty");

    if (!list.length) {
      grid.innerHTML = "";
      empty.hidden = false;
      return;
    }

    empty.hidden = true;
    grid.innerHTML = list
      .map(
        (w) => `
      <article class="glass-panel writeup-card" data-writeup-id="${escapeHtml(w.id)}" tabindex="0" role="button">
        <div class="writeup-card-top">
          <span class="sev-badge ${severityClass(w.severity)}">${escapeHtml(w.severity)}${
          w.cvss ? ` &bull; ${escapeHtml(w.cvss)}` : ""
        }</span>
          <span class="writeup-cat">${escapeHtml(w.category)}</span>
        </div>
        <h3>${escapeHtml(w.title)}</h3>
        <div class="writeup-target">${escapeHtml(w.target)}</div>
        <p class="writeup-summary">${escapeHtml(w.summary)}</p>
        <div class="tag-row">
          ${(w.tags || [])
            .slice(0, 4)
            .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
            .join("")}
        </div>
        <div class="writeup-card-footer">
          <span class="writeup-date">${escapeHtml(w.date)} &bull; ${escapeHtml(w.readTime || "5 min read")}</span>
          <span class="read-more-link">Learn more &rarr;</span>
        </div>
      </article>`
      )
      .join("");

    grid.querySelectorAll(".writeup-card").forEach((card) => {
      const open = () => openWriteupById(card.dataset.writeupId);
      card.addEventListener("click", open);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });
    });
  }

  // Writeup Reader Modal
  function openWriteupById(id) {
    const wu = (data.writeups || []).find((item) => item.id === id);
    if (!wu) return;
    currentWriteup = wu;

    $("reader-meta-top").innerHTML = `
      <span class="sev-badge ${severityClass(wu.severity)}">${escapeHtml(wu.severity)}${
      wu.cvss ? ` (CVSS ${escapeHtml(wu.cvss)})` : ""
    }</span>
      <span class="tag">${escapeHtml(wu.category)}</span>
    `;
    $("reader-title").textContent = wu.title;
    $("reader-submeta").innerHTML = `
      <span>Target: ${escapeHtml(wu.target)}</span>
      <span>Date: ${escapeHtml(wu.date)}</span>
      <span>${escapeHtml(wu.readTime || "5 min read")}</span>
    `;
    $("reader-tags").innerHTML = (wu.tags || [])
      .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
      .join("");

    const rendered = renderMarkdown(wu.content);
    const bodyEl = $("reader-content");
    bodyEl.innerHTML = rendered.html;
    bodyEl.querySelectorAll(".copy-code-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const block = rendered.codeBlocks[Number(btn.dataset.codeIdx)];
        if (block) copyText(block.code, "Code snippet");
      });
    });

    $("reader-modal").hidden = false;
    document.body.style.overflow = "hidden";
    if (window.location.hash !== `#writeup=${wu.id}`) {
      history.replaceState(null, "", `#writeup=${encodeURIComponent(wu.id)}`);
    }
  }

  function closeReader() {
    $("reader-modal").hidden = true;
    document.body.style.overflow = "";
    currentWriteup = null;
    if (window.location.hash.startsWith("#writeup=")) {
      history.replaceState(null, "", "#writeups");
    }
  }

  // Studio Modal
  function populateStudioForm() {
    const { brand, profile } = data;
    $("input-handle").value = profile.handle || "";
    $("input-brand").value = brand.logoText || "";
    $("input-title-top").value = profile.titleTop || "";
    $("input-title-highlight").value = profile.titleHighlight || "";
    $("input-email").value = profile.email || "";
    $("input-location").value = profile.location || "";
    $("input-availability").value = profile.availability || "";
    $("input-pgp").value = profile.pgpFingerprint || "";
    $("input-bio").value = profile.bio || "";
  }

  function openStudio(tabName = "profile-tab") {
    populateStudioForm();
    switchStudioTab(tabName);
    $("studio-modal").hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeStudio() {
    $("studio-modal").hidden = true;
    document.body.style.overflow = "";
  }

  function switchStudioTab(tabName) {
    document.querySelectorAll(".studio-tab").forEach((tab) => {
      tab.classList.toggle("active", tab.dataset.tab === tabName);
    });
    document.querySelectorAll(".studio-panel").forEach((panel) => {
      const isMatch = panel.dataset.panel === tabName;
      panel.hidden = !isMatch;
      panel.classList.toggle("active", isMatch);
    });
  }

  function generateExportJs() {
    return `/**
 * ============================================================================
 * PENETRATION TESTER PORTFOLIO — PROFILE & WRITEUPS CONFIGURATION
 * ============================================================================
 */

window.PORTFOLIO_DATA = ${JSON.stringify(data, null, 2)};
`;
  }

  // Event Wiring
  function initEvents() {
    // Mobile menu
    const mobileBtn = $("mobile-menu-btn");
    const mobileNav = $("mobile-nav");
    mobileBtn.addEventListener("click", () => {
      const expanded = mobileBtn.getAttribute("aria-expanded") === "true";
      mobileBtn.setAttribute("aria-expanded", String(!expanded));
      mobileNav.hidden = expanded;
    });

    mobileNav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        mobileNav.hidden = true;
        mobileBtn.setAttribute("aria-expanded", "false");
      });
    });

    // Search & Filters
    $("writeup-search").addEventListener("input", (e) => {
      searchQuery = e.target.value;
      renderWriteups();
    });

    $("severity-filter").addEventListener("change", (e) => {
      activeSeverity = e.target.value;
      renderWriteups();
    });

    $("reset-filters-btn").addEventListener("click", () => {
      activeCategory = "All";
      activeSeverity = "All";
      searchQuery = "";
      $("writeup-search").value = "";
      $("severity-filter").value = "All";
      renderCategoryFilters();
      renderWriteups();
    });

    // Navbar Search shortcut
    $("nav-search-btn").addEventListener("click", () => {
      $("writeups").scrollIntoView({ behavior: "smooth" });
      setTimeout(() => $("writeup-search").focus(), 350);
    });

    // Copy email
    $("copy-email-btn").addEventListener("click", () => {
      copyText(data.profile.email, "Email address");
    });

    // Reader Modal
    $("reader-close-btn").addEventListener("click", closeReader);
    $("reader-done-btn").addEventListener("click", closeReader);
    $("reader-modal").addEventListener("click", (e) => {
      if (e.target === $("reader-modal")) closeReader();
    });
    $("copy-writeup-link-btn").addEventListener("click", () => {
      if (currentWriteup) {
        copyText(window.location.href, "Writeup link");
      }
    });

    // Studio Modal
    $("open-studio-btn").addEventListener("click", () => openStudio("profile-tab"));
    $("footer-studio-btn").addEventListener("click", () => openStudio("export-tab"));
    $("add-writeup-trigger").addEventListener("click", () => openStudio("writeup-tab"));
    $("studio-close-btn").addEventListener("click", closeStudio);
    $("studio-modal").addEventListener("click", (e) => {
      if (e.target === $("studio-modal")) closeStudio();
    });

    document.querySelectorAll(".studio-tab").forEach((tab) => {
      tab.addEventListener("click", () => switchStudioTab(tab.dataset.tab));
    });

    // Save Profile Info
    $("studio-profile-form").addEventListener("submit", (e) => {
      e.preventDefault();
      data.profile.handle = $("input-handle").value.trim() || data.profile.handle;
      data.brand.logoText = $("input-brand").value.trim() || data.brand.logoText;
      data.profile.titleTop = $("input-title-top").value.trim() || data.profile.titleTop;
      data.profile.titleHighlight = $("input-title-highlight").value.trim() || data.profile.titleHighlight;
      data.profile.email = $("input-email").value.trim() || data.profile.email;
      data.profile.location = $("input-location").value.trim() || data.profile.location;
      data.profile.availability = $("input-availability").value.trim();
      data.profile.pgpFingerprint = $("input-pgp").value.trim();
      data.profile.bio = $("input-bio").value.trim() || data.profile.bio;

      saveOverrides(data);
      renderProfileAndBrand();
      showToast("Profile updated locally");
      closeStudio();
    });

    // Publish Writeup
    $("studio-writeup-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const title = $("wu-title").value.trim();
      const target = $("wu-target").value.trim();
      const category = $("wu-category").value;
      const severity = $("wu-severity").value;
      const cvss = $("wu-cvss").value.trim();
      const tags = $("wu-tags")
        .value.split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const summary = $("wu-summary").value.trim();
      const content = $("wu-content").value.trim();

      const words = content.split(/\s+/).filter(Boolean).length;
      const readMins = Math.max(2, Math.ceil(words / 180));
      const newWriteup = {
        id: `${slugify(title)}-${Date.now().toString(36).slice(-4)}`,
        title,
        category,
        severity,
        cvss,
        date: new Date().toISOString().slice(0, 10),
        readTime: `${readMins} min read`,
        target,
        tags: tags.length ? tags : [category],
        summary,
        content,
      };

      data.writeups.unshift(newWriteup);
      saveOverrides(data);
      renderCategoryFilters();
      renderWriteups();
      $("studio-writeup-form").reset();
      showToast("Writeup added locally");
      closeStudio();
      openWriteupById(newWriteup.id);
    });

    // Reset localStorage
    $("reset-local-storage-btn").addEventListener("click", () => {
      localStorage.removeItem(STORAGE_KEY);
      data = deepClone(window.PORTFOLIO_DATA || {});
      renderProfileAndBrand();
      renderCategoryFilters();
      renderWriteups();
      populateStudioForm();
      showToast("Reset to data/portfolio-data.js defaults");
    });

    // Export / Download JS
    $("download-data-js-btn").addEventListener("click", () => {
      const blob = new Blob([generateExportJs()], { type: "application/javascript" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "portfolio-data.js";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast("Downloaded portfolio-data.js");
    });

    $("copy-data-js-btn").addEventListener("click", () => {
      copyText(generateExportJs(), "portfolio-data.js");
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!$("reader-modal").hidden) closeReader();
        if (!$("studio-modal").hidden) closeStudio();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        $("writeups").scrollIntoView({ behavior: "smooth" });
        setTimeout(() => $("writeup-search").focus(), 250);
      }
    });

    // Active nav highlight on scroll
    const sections = ["home", "about", "writeups", "certifications", "contact"];
    window.addEventListener(
      "scroll",
      () => {
        const scrollPos = window.scrollY + 140;
        let current = "home";
        for (const id of sections) {
          const el = $(id);
          if (el && el.offsetTop <= scrollPos) {
            current = id;
          }
        }
        document.querySelectorAll(".nav-link").forEach((link) => {
          link.classList.toggle("active", link.getAttribute("href") === `#${current}`);
        });
      },
      { passive: true }
    );
  }

  function init() {
    renderProfileAndBrand();
    renderCategoryFilters();
    renderWriteups();
    initEvents();

    // Open direct writeup hash if present
    if (window.location.hash.startsWith("#writeup=")) {
      const id = decodeURIComponent(window.location.hash.slice("#writeup=".length));
      openWriteupById(id);
    }
  }

  init();
})();

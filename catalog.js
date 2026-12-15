/* OpenVID catalog: discover every repository CSV and read the lowercase name,url schema. */
(() => {
  const OWNER = "otizemlanetzag";
  const REPO = "openvid";
  const BRANCH = "main";
  const API_TREE = `https://api.github.com/repos/${OWNER}/${REPO}/git/trees/${BRANCH}?recursive=1`;
  const RAW_BASE = `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/`;

  function parseCSV(text) {
    const rows = [];
    let row = [], field = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '"' && quoted && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = !quoted;
      else if (c === ',' && !quoted) { row.push(field); field = ""; }
      else if ((c === '\n' || c === '\r') && !quoted) {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        if (row.some(value => value.trim())) rows.push(row);
        row = []; field = "";
      } else field += c;
    }
    row.push(field);
    if (row.some(value => value.trim())) rows.push(row);
    if (!rows.length) return [];
    const headers = rows.shift().map(value => value.trim().toLowerCase());
    const nameIndex = headers.indexOf("name");
    const urlIndex = headers.indexOf("url");
    if (nameIndex < 0 || urlIndex < 0) return [];
    return rows.map(values => ({
      name: (values[nameIndex] || "").trim(),
      url: (values[urlIndex] || "").trim()
    })).filter(video => video.name && /^https?:\/\//i.test(video.url));
  }

  const encodePath = path => path.split("/").map(encodeURIComponent).join("/");
  const slugName = path => path.split("/").filter(Boolean).pop() || "Videos";
  const displayName = path => slugName(path).replace(/[-_]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
  const normalPath = path => decodeURIComponent(path || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").toLowerCase();

  async function load() {
    const response = await fetch(API_TREE, { cache: "no-store" });
    if (!response.ok) throw new Error("Could not scan the site's CSV files (GitHub API).");
    const tree = await response.json();
    if (tree.truncated) throw new Error("The repository is too large for a complete CSV scan.");
    const csvFiles = (tree.tree || []).filter(item => item.type === "blob" && item.path.toLowerCase().endsWith(".csv"));
    const collections = await Promise.all(csvFiles.map(async file => {
      const csvResponse = await fetch(RAW_BASE + encodePath(file.path), { cache: "no-store" });
      if (!csvResponse.ok) return { path: file.path, videos: [] };
      return { path: file.path, videos: parseCSV(await csvResponse.text()) };
    }));
    const videos = [];
    const grouped = new Map();
    for (const collection of collections) {
      const folder = collection.path.includes("/") ? collection.path.slice(0, collection.path.lastIndexOf("/")) : "__root__";
      const collectionName = folder === "__root__" ? "Videos" : displayName(folder);
      for (const video of collection.videos) {
        const item = { ...video, collection: folder, collectionName, csv: collection.path };
        videos.push(item);
        if (!grouped.has(folder)) grouped.set(folder, []);
        grouped.get(folder).push(item);
      }
    }
    return { videos, collections: [...grouped.entries()].map(([path, items]) => ({ path, name: path === "__root__" ? "Videos" : displayName(path), videos: items })) };
  }

  function watchUrl(video, time = 0) {
    return "/watch/?video=" + encodeURIComponent(video.url) + (time > 0 ? "&time=" + Math.floor(time) : "");
  }
  function collectionUrl(path) {
    if (path === "__root__") return "/videos/index.html";
    return "/" + path.split("/").map(encodeURIComponent).join("/") + "/index.html";
  }
  function collectionForCurrentPage(catalog) {
    const current = normalPath(location.pathname.replace(/\/index\.html$/i, ""));
    return catalog.collections.find(item => item.path === "__root__" ? current === "videos" : normalPath(item.path) === current);
  }
  function renderCollections(target, catalog) {
    target.replaceChildren();
    catalog.collections.forEach(collection => {
      const a = document.createElement("a");
      a.className = "collection";
      a.href = collectionUrl(collection.path);
      a.textContent = collection.name + " (" + collection.videos.length + ")";
      target.appendChild(a);
    });
    if (!catalog.collections.length) target.textContent = "No valid CSV collections found.";
  }
  function renderVideos(target, videos) {
    target.replaceChildren();
    videos.forEach(video => {
      const a = document.createElement("a");
      a.className = "result";
      a.href = watchUrl(video);
      a.textContent = video.name;
      target.appendChild(a);
    });
    if (!videos.length) target.textContent = "No videos found in this collection.";
  }

  window.OpenVIDCatalog = { load, watchUrl, collectionUrl, collectionForCurrentPage, renderCollections, renderVideos, normalPath };
})();
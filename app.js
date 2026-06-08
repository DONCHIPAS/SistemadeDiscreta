(function () {
  "use strict";

  const STORAGE_KEY = "linuxTree";
  const DEPTH_COLORS = ["#58a6ff", "#3fb950", "#ffa657", "#bc8cff", "#f778ba"];
  const ANIMATION_DELAY_MS = 400;

  const DEFAULT_TREE = {
    name: "Linux Kernel",
    versionInfo: "v1.0 (1991)",
    depth: 0,
    children: [
      {
        name: "Debian",
        versionInfo: "v1.1 (1996)",
        depth: 1,
        children: [
          {
            name: "Ubuntu",
            versionInfo: "v4.10 (2004)",
            depth: 2,
            children: [
              { name: "Ubuntu LTS", versionInfo: "22.04", depth: 3, children: [] },
              { name: "Pop!_OS", versionInfo: "22.04", depth: 3, children: [] },
            ],
          },
          {
            name: "Kali",
            versionInfo: "v1.0 (2013)",
            depth: 2,
            children: [{ name: "Kali 2024", versionInfo: "2024.1", depth: 3, children: [] }],
          },
        ],
      },
      {
        name: "Red Hat",
        versionInfo: "v2.0 (1994)",
        depth: 1,
        children: [
          {
            name: "Fedora",
            versionInfo: "v1 (2003)",
            depth: 2,
            children: [{ name: "Fedora 39", versionInfo: "v39", depth: 3, children: [] }],
          },
          {
            name: "CentOS",
            versionInfo: "v2 (2004)",
            depth: 2,
            children: [{ name: "Rocky Linux", versionInfo: "v9", depth: 3, children: [] }],
          },
        ],
      },
      {
        name: "Slackware",
        versionInfo: "v1.0 (1993)",
        depth: 1,
        children: [
          {
            name: "openSUSE",
            versionInfo: "v10 (2005)",
            depth: 2,
            children: [{ name: "Tumbleweed", versionInfo: "Rolling", depth: 3, children: [] }],
          },
        ],
      },
    ],
  };

  let treeData = null;
  let nodeMap = new Map();
  let selectedNode = null;
  let animationToken = 0;
  let svg, zoomLayer, contentLayer, zoomBehavior;

  const els = {
    theoremBadge: document.getElementById("theorem-badge"),
    theoremDetail: document.getElementById("theorem-detail"),
    statNodes: document.getElementById("stat-nodes"),
    statEdges: document.getElementById("stat-edges"),
    statHeight: document.getElementById("stat-height"),
    statLeaves: document.getElementById("stat-leaves"),
    traversalList: document.getElementById("traversal-list"),
    selName: document.getElementById("sel-name"),
    selVersion: document.getElementById("sel-version"),
    selDepth: document.getElementById("sel-depth"),
    selLeaf: document.getElementById("sel-leaf"),
    selPath: document.getElementById("sel-path"),
    btnPreorder: document.getElementById("btn-preorder"),
    btnBfs: document.getElementById("btn-bfs"),
    btnReset: document.getElementById("btn-reset"),
    editName: document.getElementById("edit-name"),
    editVersion: document.getElementById("edit-version"),
    addName: document.getElementById("add-name"),
    addVersion: document.getElementById("add-version"),
    btnSave: document.getElementById("btn-save"),
    btnAddChild: document.getElementById("btn-add-child"),
    btnDelete: document.getElementById("btn-delete"),
    btnExport: document.getElementById("btn-export"),
    btnImport: document.getElementById("btn-import"),
    fileImport: document.getElementById("file-import"),
    btnRestore: document.getElementById("btn-restore"),
    crudMessage: document.getElementById("crud-message"),
  };

  function cloneTree(node) {
    return {
      name: node.name,
      versionInfo: node.versionInfo,
      depth: node.depth,
      children: (node.children || []).map(cloneTree),
    };
  }

  function recalculateDepths(node, depth) {
    node.depth = depth;
    (node.children || []).forEach((child) => recalculateDepths(child, depth + 1));
  }

  function buildNodeMap(node, parent) {
    node.parent = parent || null;
    nodeMap.set(node.name, node);
    (node.children || []).forEach((child) => buildNodeMap(child, node));
  }

  function validateUniqueName(name, excludeNode) {
    const trimmed = name.trim();
    if (!trimmed) return "El nombre no puede estar vacío.";
    const existing = nodeMap.get(trimmed);
    if (existing && existing !== excludeNode) return `Ya existe un nodo llamado "${trimmed}".`;
    return null;
  }

  function validateTreeJson(obj) {
    if (!obj || typeof obj.name !== "string" || !obj.name.trim()) return false;
    if (!Array.isArray(obj.children)) return false;
    return obj.children.every(validateTreeJson);
  }

  function normalizeTree(raw) {
    const tree = cloneTree(raw);
    if (!tree.children) tree.children = [];
    recalculateDepths(tree, 0);
    return tree;
  }

  function saveToStorage() {
    try {
      const serializable = cloneTree(treeData);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
    } catch (err) {
      showCrudMessage("No se pudo guardar en localStorage: " + err.message, "error");
    }
  }

  function loadFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!validateTreeJson(parsed)) return null;
      return normalizeTree(parsed);
    } catch {
      return null;
    }
  }

  function showCrudMessage(text, type) {
    els.crudMessage.textContent = text;
    els.crudMessage.className = "crud-message " + (type === "error" ? "msg-error" : "msg-success");
    if (text) {
      clearTimeout(showCrudMessage._timer);
      showCrudMessage._timer = setTimeout(() => {
        els.crudMessage.textContent = "";
        els.crudMessage.className = "crud-message";
      }, 4000);
    }
  }

  function rebuildTree(selectName) {
    nodeMap = new Map();
    buildNodeMap(treeData, null);
    updateStats();
    clearTraversalVisuals();
    renderTree(treeData);

    const nameToSelect = selectName || (selectedNode && selectedNode.name) || treeData.name;
    const node = nodeMap.get(nameToSelect) || treeData;
    selectNode(node);
    saveToStorage();
  }

  function addChild(parent, name, versionInfo) {
    const err = validateUniqueName(name);
    if (err) return err;
    const child = {
      name: name.trim(),
      versionInfo: (versionInfo || "").trim() || "—",
      depth: parent.depth + 1,
      children: [],
    };
    if (!parent.children) parent.children = [];
    parent.children.push(child);
    return null;
  }

  function updateNode(node, newName, newVersion) {
    const err = validateUniqueName(newName, node);
    if (err) return err;
    node.name = newName.trim();
    node.versionInfo = (newVersion || "").trim() || "—";
    return null;
  }

  function deleteNode(node) {
    if (!node.parent) return "No se puede eliminar la raíz del árbol.";
    const siblings = node.parent.children;
    const idx = siblings.indexOf(node);
    if (idx >= 0) siblings.splice(idx, 1);
    return null;
  }

  function countNodes(node) {
    if (!node) return 0;
    return 1 + (node.children || []).reduce((sum, c) => sum + countNodes(c), 0);
  }

  function countEdges(node) {
    if (!node) return 0;
    const childCount = (node.children || []).length;
    return childCount + (node.children || []).reduce((sum, c) => sum + countEdges(c), 0);
  }

  function computeHeight(node) {
    if (!node) return -1;
    if (!node.children || node.children.length === 0) return node.depth;
    return Math.max(...node.children.map(computeHeight));
  }

  function countLeaves(node) {
    if (!node) return 0;
    if (!node.children || node.children.length === 0) return 1;
    return node.children.reduce((sum, c) => sum + countLeaves(c), 0);
  }

  function pathFromRoot(node) {
    const path = [];
    let current = node;
    while (current) {
      path.unshift(current.name);
      current = current.parent;
    }
    return path.join(" → ");
  }

  function preOrderList(node, result) {
    if (!node) return result;
    result.push(node.name);
    (node.children || []).forEach((c) => preOrderList(c, result));
    return result;
  }

  function bfsList(node) {
    const result = [];
    if (!node) return result;
    const queue = [node];
    while (queue.length > 0) {
      const current = queue.shift();
      result.push(current.name);
      queue.push(...(current.children || []));
    }
    return result;
  }

  function updateStats() {
    const n = countNodes(treeData);
    const e = countEdges(treeData);
    const height = computeHeight(treeData);
    const leaves = countLeaves(treeData);
    const holds = e === n - 1;

    els.statNodes.textContent = n;
    els.statEdges.textContent = e;
    els.statHeight.textContent = height;
    els.statLeaves.textContent = leaves;

    els.theoremBadge.textContent = holds ? "Cumple" : "No cumple";
    els.theoremBadge.className = "badge " + (holds ? "success" : "fail");
    els.theoremDetail.textContent = `${n} nodos, ${e} aristas (n−1 = ${n - 1})`;
  }

  function updateSelectionPanel(node) {
    if (!node) {
      els.selName.textContent = "—";
      els.selVersion.textContent = "—";
      els.selDepth.textContent = "—";
      els.selLeaf.textContent = "—";
      els.selPath.textContent = "—";
      return;
    }
    const isLeaf = !node.children || node.children.length === 0;
    els.selName.textContent = node.name;
    els.selVersion.textContent = node.versionInfo;
    els.selDepth.textContent = node.depth;
    els.selLeaf.textContent = isLeaf ? "Sí" : "No";
    els.selPath.textContent = pathFromRoot(node);
  }

  function syncEditForm(node) {
    if (!node) {
      els.editName.value = "";
      els.editVersion.value = "";
      els.btnSave.disabled = true;
      els.btnAddChild.disabled = true;
      els.btnDelete.disabled = true;
      return;
    }
    els.editName.value = node.name;
    els.editVersion.value = node.versionInfo;
    els.btnSave.disabled = false;
    els.btnAddChild.disabled = false;
    els.btnDelete.disabled = !node.parent;
  }

  function setButtonsDisabled(disabled) {
    els.btnPreorder.disabled = disabled;
    els.btnBfs.disabled = disabled;
  }

  function clearTraversalVisuals() {
    d3.selectAll(".node").classed("traversal-active", false).classed("traversal-visited", false);
    d3.selectAll(".link").classed("highlight", false);
    els.traversalList.innerHTML = "";
  }

  function renderTraversalList(order) {
    els.traversalList.innerHTML = "";
    order.forEach((name, i) => {
      const li = document.createElement("li");
      li.textContent = `${i + 1}. ${name}`;
      li.dataset.name = name;
      els.traversalList.appendChild(li);
    });
  }

  function scrollTraversalItemIntoView(li) {
    const list = els.traversalList;
    const liTop = li.offsetTop;
    const liBottom = liTop + li.offsetHeight;
    if (liTop < list.scrollTop) {
      list.scrollTop = liTop;
    } else if (liBottom > list.scrollTop + list.clientHeight) {
      list.scrollTop = liBottom - list.clientHeight;
    }
  }

  function highlightNode(name, mode) {
    d3.selectAll(".node").each(function (d) {
      const sel = d3.select(this);
      if (d.data.name === name) {
        sel.classed("traversal-active", mode === "active");
        sel.classed("traversal-visited", mode === "visited");
      } else if (mode === "active") {
        sel.classed("traversal-active", false);
      }
    });

    const items = els.traversalList.querySelectorAll("li");
    items.forEach((li) => {
      li.classList.remove("active", "visited");
      if (li.dataset.name === name) {
        li.classList.add(mode === "active" ? "active" : "visited");
      } else if (mode === "visited") {
        const idx = Array.from(items).findIndex((el) => el.dataset.name === name);
        const liIdx = Array.from(items).indexOf(li);
        if (liIdx < idx) li.classList.add("visited");
      }
    });

    if (mode === "active") {
      const activeLi = els.traversalList.querySelector(`li[data-name="${CSS.escape(name)}"]`);
      if (activeLi) scrollTraversalItemIntoView(activeLi);
    }
  }

  async function animateTraversal(order) {
    const token = ++animationToken;
    setButtonsDisabled(true);
    clearTraversalVisuals();
    renderTraversalList(order);

    for (let i = 0; i < order.length; i++) {
      if (token !== animationToken) return;
      highlightNode(order[i], "active");
      await sleep(ANIMATION_DELAY_MS);
      highlightNode(order[i], "visited");
    }

    d3.selectAll(".node").classed("traversal-active", false);
    setButtonsDisabled(false);
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function selectNode(node) {
    selectedNode = node;
    d3.selectAll(".node").classed("selected", (d) => d.data.name === node.name);
    updateSelectionPanel(node);
    syncEditForm(node);
  }

  function exportJson() {
    const json = JSON.stringify(cloneTree(treeData), null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "tree.json";
    a.click();
    URL.revokeObjectURL(url);
    showCrudMessage("Árbol exportado como tree.json", "success");
  }

  function importJsonFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!validateTreeJson(parsed)) {
          showCrudMessage("JSON inválido: debe tener name y children.", "error");
          return;
        }
        treeData = normalizeTree(parsed);
        rebuildTree(treeData.name);
        showCrudMessage("Árbol importado correctamente.", "success");
      } catch (err) {
        showCrudMessage("Error al leer JSON: " + err.message, "error");
      }
    };
    reader.readAsText(file);
  }

  function restoreOriginal() {
    if (!confirm("¿Restaurar el árbol Linux Genealogy original? Se perderán los cambios no exportados.")) {
      return;
    }
    treeData = normalizeTree(DEFAULT_TREE);
    localStorage.removeItem(STORAGE_KEY);
    rebuildTree(treeData.name);
    els.addName.value = "";
    els.addVersion.value = "";
    showCrudMessage("Árbol original restaurado.", "success");
  }

  function computeNodeSpacing(root) {
    const charWidth = 6.5;
    const minGap = 72;
    let maxLabel = minGap;
    root.each((d) => {
      const nameW = (d.data.name || "").length * charWidth + 24;
      const verW = (d.data.versionInfo || "").length * (charWidth * 0.85) + 24;
      maxLabel = Math.max(maxLabel, nameW, verW);
    });
    return maxLabel;
  }

  function renderTree(data) {
    const container = document.getElementById("tree-container");
    const panelWidth = container.clientWidth || 900;
    const panelHeight = container.clientHeight || 500;
    const root = d3.hierarchy(data);
    const maxDepth = root.height;
    const levelSpacing = 100;

    d3.select("#tree-svg").selectAll("*").remove();

    svg = d3
      .select("#tree-svg")
      .attr("width", "100%")
      .attr("height", "100%")
      .attr("preserveAspectRatio", "xMidYMid meet");

    zoomBehavior = d3
      .zoom()
      .scaleExtent([0.3, 3])
      .on("zoom", (event) => zoomLayer.attr("transform", event.transform));

    svg.call(zoomBehavior);

    zoomLayer = svg.append("g");
    contentLayer = zoomLayer.append("g");

    const nodeSpacing = computeNodeSpacing(root);
    const treeLayout = d3.tree().nodeSize([nodeSpacing, levelSpacing]);
    treeLayout(root);

    const xExtent = d3.extent(root.descendants(), (d) => d.x);
    const hPad = 40;
    const contentWidth = xExtent[1] - xExtent[0] + hPad * 2;
    const treeWidth = Math.max(panelWidth, contentWidth);
    const treeHeight = Math.max(panelHeight, (maxDepth + 1) * levelSpacing + 80);

    svg.attr("viewBox", [0, 0, treeWidth, treeHeight]);

    const xMid = (xExtent[0] + xExtent[1]) / 2;
    contentLayer.attr("transform", `translate(${treeWidth / 2 - xMid}, 40)`);

    const linkGen = d3.linkVertical().x((d) => d.x).y((d) => d.y);

    contentLayer
      .selectAll(".link")
      .data(root.links())
      .join("path")
      .attr("class", "link")
      .attr("d", linkGen);

    const node = contentLayer
      .selectAll(".node")
      .data(root.descendants())
      .join("g")
      .attr("class", "node")
      .attr("transform", (d) => `translate(${d.x},${d.y})`)
      .on("click", (event, d) => {
        event.stopPropagation();
        selectNode(d.data);
      })
      .on("mouseenter", function (event, d) {
        d3.select(this).raise();
        contentLayer
          .selectAll(".link")
          .filter((l) => l.target.data.name === d.data.name)
          .classed("highlight", true);
      })
      .on("mouseleave", function () {
        contentLayer.selectAll(".link").classed("highlight", false);
      });

    node
      .append("circle")
      .attr("r", 10)
      .attr("fill", (d) => DEPTH_COLORS[d.data.depth % DEPTH_COLORS.length]);

    node
      .append("text")
      .attr("class", "node-label")
      .attr("dy", -16)
      .attr("text-anchor", "middle")
      .text((d) => d.data.name);

    node
      .append("text")
      .attr("class", "node-version")
      .attr("dy", 24)
      .attr("text-anchor", "middle")
      .text((d) => d.data.versionInfo);

    if (selectedNode) {
      d3.selectAll(".node").classed("selected", (d) => d.data.name === selectedNode.name);
    }
  }

  function bindControls() {
    els.btnPreorder.addEventListener("click", () => {
      animationToken++;
      animateTraversal(preOrderList(treeData, []));
    });

    els.btnBfs.addEventListener("click", () => {
      animationToken++;
      animateTraversal(bfsList(treeData));
    });

    els.btnReset.addEventListener("click", () => {
      animationToken++;
      clearTraversalVisuals();
      setButtonsDisabled(false);
      if (selectedNode) selectNode(selectedNode);
    });

    els.btnSave.addEventListener("click", () => {
      if (!selectedNode) return;
      const err = updateNode(selectedNode, els.editName.value, els.editVersion.value);
      if (err) {
        showCrudMessage(err, "error");
        return;
      }
      const newName = selectedNode.name;
      rebuildTree(newName);
      showCrudMessage("Nodo actualizado.", "success");
    });

    els.btnAddChild.addEventListener("click", () => {
      if (!selectedNode) return;
      const err = addChild(selectedNode, els.addName.value, els.addVersion.value);
      if (err) {
        showCrudMessage(err, "error");
        return;
      }
      const childName = els.addName.value.trim();
      els.addName.value = "";
      els.addVersion.value = "";
      rebuildTree(childName);
      showCrudMessage(`Hijo "${childName}" agregado.`, "success");
    });

    els.btnDelete.addEventListener("click", () => {
      if (!selectedNode || !selectedNode.parent) return;
      const name = selectedNode.name;
      const subtreeSize = countNodes(selectedNode);
      const msg =
        subtreeSize > 1
          ? `¿Eliminar "${name}" y sus ${subtreeSize - 1} descendiente(s)?`
          : `¿Eliminar el nodo "${name}"?`;
      if (!confirm(msg)) return;

      const parent = selectedNode.parent;
      const err = deleteNode(selectedNode);
      if (err) {
        showCrudMessage(err, "error");
        return;
      }
      rebuildTree(parent.name);
      showCrudMessage(`Nodo "${name}" eliminado.`, "success");
    });

    els.btnExport.addEventListener("click", exportJson);

    els.btnImport.addEventListener("click", () => els.fileImport.click());

    els.fileImport.addEventListener("change", () => {
      const file = els.fileImport.files[0];
      if (file) importJsonFile(file);
      els.fileImport.value = "";
    });

    els.btnRestore.addEventListener("click", restoreOriginal);

    window.addEventListener("resize", () => {
      if (treeData) renderTree(treeData);
    });
  }

  async function loadTreeData() {
    const fromStorage = loadFromStorage();
    if (fromStorage) return fromStorage;

    try {
      const response = await fetch("data/tree.json");
      if (response.ok) {
        const parsed = await response.json();
        if (validateTreeJson(parsed)) return normalizeTree(parsed);
      }
    } catch {
      /* fallback to embedded */
    }

    return normalizeTree(DEFAULT_TREE);
  }

  async function init() {
    if (typeof d3 === "undefined") {
      document.querySelector(".tree-panel").innerHTML =
        '<p style="padding:2rem;color:#f85149">Error: D3 no cargó. Verifica vendor/d3.v7.min.js</p>';
      return;
    }

    treeData = await loadTreeData();
    nodeMap = new Map();
    buildNodeMap(treeData, null);
    updateStats();
    bindControls();
    renderTree(treeData);
    selectNode(treeData);
  }

  init();
})();

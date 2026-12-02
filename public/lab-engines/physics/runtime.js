/* global PhysicsCanvas, PIXI, labSend, labFail */
(async () => {
  const catalog = await (await fetch('catalog.json')).json();
  const id = new URLSearchParams(location.search).get('scene') || '333';
  const entry = catalog.find(item => item.id === id);
  if (!entry) throw new Error('没有找到这个实验。');
  const options = { useLan: 'zh', preventDefault: false, winresize: true, resolution: 1, fps: 30, isMobile: false, forceHDV: false, editRectEnabled: false, assets: 'assets/', yndingzhi: false, isNBEditorSDK: false, setDom$ScaleW: true, modules: [entry.module] };
  const main = window.engine = new PhysicsCanvas(null, options);
  main.setUserSettings(options); main.autoSave = false; main.canRender = true;
  main.setSingleTouchStageMove(true); main.switchPareDom(document.getElementById('stage'));
  await new Promise((resolve, reject) => {
    const deadline = Date.now() + 25000;
    const timer = setInterval(() => { if (main._isInited) { clearInterval(timer); resolve(); } else if (Date.now() > deadline) { clearInterval(timer); reject(new Error('物理引擎加载超时，请重试。')); } }, 80);
  });
  if (!await main.setData(await (await fetch(entry.file)).json())) throw new Error('实验场景未能载入。');
  main.setMuted(true);
  let pendingPost = null, connecting = false;
  const terminalLayer = document.createElement('div');
  terminalLayer.id = 'connection-terminals';
  terminalLayer.setAttribute('aria-label', '点击两个接线柱连线');
  terminalLayer.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
  document.getElementById('stage').appendChild(terminalLayer);
  const terminalStyle = document.createElement('style');
  terminalStyle.textContent = '.terminal{position:absolute;width:24px;height:24px;margin:-12px;border:1px solid #70cbd68c;border-radius:50%;background:#113d4b12;pointer-events:auto;cursor:crosshair;padding:0;touch-action:none}.terminal:hover,.terminal:focus-visible{background:#70e1ee70;outline:2px solid #c3faff}.terminal[aria-pressed="true"]{background:#ffd15e9c;border:3px solid #ffe5a0;box-shadow:0 0 0 4px #ffcc3b33}';
  document.head.appendChild(terminalStyle);
  const terminals = new Map();
  const connectionNotice = message => labSend('connection', { pending: Boolean(pendingPost), busy: connecting, message });
  const cancelConnection = () => { pendingPost = null; connectionNotice('依次点击两个接线柱即可连接；点击导线后可删除。'); };
  const wirePosts = wire => [wire.bposter0, wire.bposter1].map(post => wire.elecUtil.getWireLinkBposter(post));
  const isWire = eq => eq?.definitionName === 'ElecWire';
  const connect = async post => {
    if (connecting) return;
    if (!pendingPost) { pendingPost = post; main.deSelected(); connectionNotice('已选起点，请点击另一个接线柱；再次点击起点可取消。'); return; }
    const start = pendingPost;
    pendingPost = null;
    if (start === post) { cancelConnection(); return; }
    if (main.getEquipmentArr(true).some(eq => isWire(eq) && (() => { const ends = wirePosts(eq); return ends.includes(start) && ends.includes(post); })())) {
      connectionNotice('这两个接线柱已经连接。'); return;
    }
    connecting = true; connectionNotice('正在连接…');
    let wire;
    try {
      const added = await main.addComp([{ name: 'ElecWire', p: main.view.toLocal(new PIXI.Point(main.W / 2, main.H / 2)) }], true);
      wire = added?.[0];
      if (!wire || !terminals.has(String(start.UID)) || !terminals.has(String(post.UID))) throw new Error('接线柱已移除，请重新选择。');
      wire.linkWireBindMC(wire.bposter0, start.BindMC);
      wire.linkWireBindMC(wire.bposter1, post.BindMC);
      start.bindingFllowIng(); post.bindingFllowIng();
      wire.Resistance = .00001;
      configureWires(); routeWire(wire, true);
      wire.branchChange = true; wire.diyChanged();
      main.setCurElec(wire);
      labSend('changed'); connectionNotice('已连接。可以继续点击下一对接线柱，或选中导线后删除。');
    } catch (error) {
      if (wire) main.removeEquipment(wire);
      connectionNotice(error.message || '连接失败，请重试。');
    } finally { connecting = false; connectionNotice(); }
  };
  // Rebuild only when apparatus changes; update target positions every frame so
  // hit areas follow dragging, zooming, panning and the fullscreen canvas.
  const updateTerminals = () => {
    const live = new Set();
    const rect = main.canvas.getBoundingClientRect();
    for (const eq of main.getEquipmentArr(true)) {
      if (isWire(eq) || !eq.worldVisible) continue;
      eq.bPsArr?.forEach((post, index) => {
        if (!post.canStartDrawElecWire || !post.BindMC.enabled || post.BindMC.cannotBindWire) return;
        const id = String(post.UID); live.add(id);
        let button = terminals.get(id)?.button;
        if (!button) {
          button = document.createElement('button'); button.className = 'terminal'; button.type = 'button';
          button.dataset.terminalId = id;
          button.setAttribute('aria-label', `${eq.getShowName?.() || eq.definitionName} 接线柱 ${index + 1}`);
          button.addEventListener('pointerdown', event => event.stopPropagation());
          button.addEventListener('click', event => { event.stopPropagation(); void connect(post); });
          terminalLayer.appendChild(button); terminals.set(id, { button, post });
        }
        const point = post.BindMC.toGlobal(new PIXI.Point());
        button.style.left = `${rect.left + point.x * rect.width / main.W}px`;
        button.style.top = `${rect.top + point.y * rect.height / main.H}px`;
        button.setAttribute('aria-pressed', String(pendingPost === post));
        button.disabled = connecting;
      });
    }
    for (const [id, item] of terminals) if (!live.has(id)) { item.button.remove(); terminals.delete(id); if (pendingPost === item.post) cancelConnection(); }
  };
  const routeSignatures = new WeakMap();
  const routeWire = (wire, force = false) => {
    if (!wire.h1_mc || !wire.h2_mc || wire.lineG.isTiDown || wire._isTouDown) return;
    const ends = wirePosts(wire);
    if (!ends[0] || !ends[1]) return;
    const a = wire.toLocal(new PIXI.Point(), ends[0].BindMC), b = wire.toLocal(new PIXI.Point(), ends[1].BindMC);
    const signature = [a.x, a.y, b.x, b.y].map(n => Math.round(n * 10)).join(',');
    if (!force && routeSignatures.get(wire) === signature) return;
    routeSignatures.set(wire, signature);
    // Short links stay straight. Longer links use two rounded right-angle bends.
    const points = [a];
    if (Math.abs(a.y - b.y) > 35 && Math.abs(a.x - b.x) > 35) {
      const midX = (a.x + b.x) / 2;
      points.push(new PIXI.Point(midX, a.y), new PIXI.Point(midX, b.y));
    }
    points.push(b);
    wire.setPArr(points.map(p => ({ p })));
  };
  const configuredWires = new WeakSet();
  const configureWires = () => {
    for (const wire of main.getEquipmentArr(true)) {
      if (wire.definitionName !== 'ElecWire' || !wire.lineG || configuredWires.has(wire)) continue;
      // The standalone engine handles line bending without selecting the wire.
      // Connected endpoints stay noninteractive until the wire is selected.
      const showHandles = wire.show_h_mc;
      wire.show_h_mc = function (show) { showHandles.call(this, show || main.curElec === this); };
      wire.lineG.on('pointerdown', () => main.setCurElec(wire));
      configuredWires.add(wire);
    }
  };
  configureWires();
  let animation;
  const follow = () => {
    updateTerminals();
    for (const eq of main.getEquipmentArr(true)) if (isWire(eq)) routeWire(eq);
    animation = requestAnimationFrame(follow);
  };
  follow();
  main.canvas.addEventListener('pointerdown', () => { if (pendingPost) cancelConnection(); }, true);
  addEventListener('keydown', event => {
    if (event.key === 'Escape') cancelConnection();
    if ((event.key === 'Delete' || event.key === 'Backspace') && isWire(main.curElec)) {
      event.preventDefault(); event.stopImmediatePropagation(); main.deleteCurrent(); labSend('changed');
    }
  }, true);
  const group = main.getLibraryData()?.[main.globalConfig.version];
  const equipment = (group?.equipments || []).filter(item => item.visible && !item.isLock && item.definitionName !== 'ElecWire').map(item => ({ id: item.definitionName, name: item.name }));
  const allowed = new Set(equipment.map(item => item.id));
  labSend('ready', { equipment });
  window.labCommand = async ({ action, id: target, data, requestId, value, property, unit }) => {
    if (action === 'snapshot') { labSend('snapshot', { requestId, data: main.getDataObj() }); return; }
    if (action === 'cancel-connection') cancelConnection();
    if (action === 'restore') { cancelConnection(); if (!data?.properties?.data || data.properties.data.version !== main.globalConfig.version) throw new Error('方案所属实验类型不匹配。'); if (!await main.setData(data)) throw new Error('方案恢复失败。'); main.setMuted(true); configureWires(); }
    if (action === 'add') {
      if (!allowed.has(target)) return;
      const p = main.view.toLocal(new PIXI.Point(main.W / 2, main.H / 2));
      const added = await main.addComp([{ name: target, p }], true);
      if (added?.length === 1) main.setCurElec(added[0]);
      configureWires();
    }
    if (action === 'clear') { cancelConnection(); main.clear(); main.setDefaultBlank({ gradeId: 2 }); }
    if (action === 'pause') { main.isRunning ? main.stop() : main.run(); main.setMuted(true); }
    if (action === 'delete') main.deleteCurrent();
    if (action === 'zoom') main.viewScale = Math.min(4, Math.max(.15, main.viewScale * value));
    if (action === 'set') {
      const eq = main.getElementFromUID(target);
      const prop = eq?.getSettingPropertyList?.().find(item => item.name === property);
      const number = Number(value);
      if (!prop || !Number.isFinite(number) || !prop.unit?.some(item => item.name === unit)) return;
      if (number < (prop.validate?.minValue ?? -1e6) || number > (prop.validate?.maxValue ?? 1e6)) throw new Error('参数超出器材允许的范围。');
      eq.setSinglePropertyValue(property, unit, number);
    }
    labSend('changed');
  };
  let previous = '';
  const updates = setInterval(() => {
    configureWires();
    const list = main.getEquipmentPropertyList?.() || [];
    const selected = list.find(item => item.uid === main.curElec?.UID);
    const selection = isWire(main.curElec) ? { uid: main.curElec.UID, name: '导线', isWire: true, values: {}, settings: [], readouts: [] } : selected ? { uid: selected.uid, name: selected.name, values: selected.propValue, settings: selected.settingPropertyList || [], readouts: selected.displayPropertyList || [] } : null;
    const next = JSON.stringify(selection);
    if (next !== previous) { previous = next; labSend('selection', { selection }); }
    labSend('running', { running: main.isRunning });
  }, 450);
  // The standalone frame owns the engine's lifetime. Stop it before the browser
  // releases the document; this engine build's destroy() iterates module keys.
  addEventListener('pagehide', () => { cancelAnimationFrame(animation); clearInterval(updates); main.stop(); main.canRender = false; }, { once: true });
})().catch(labFail);

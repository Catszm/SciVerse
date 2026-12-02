/* global ChemicalMain, NBCommand, NBEvent, labSend, labFail */
(async () => {
  const scene = await (await fetch('guide-scene.json')).json();
  const main = window.engine = window.chemicalMain = new ChemicalMain(document.getElementById('stage'), {});
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('化学引擎加载超时，请重试。')), 25000);
    main.once('loaded', () => { clearTimeout(timer); resolve(); });
  });
  const restore = data => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('化学场景加载超时。')), 20000);
    main.once(NBEvent.communicate.angular.LOADED_RESTORE_DATA, () => { clearTimeout(timer); main.showAllEqu({ pW: 1.15 }); resolve(); });
    main.execute(NBCommand.RESTORE_DATA, data);
  });
  await restore(scene.chemData);
  main.setMuted(true);
  // The guide disables the brown dropper's bulb and expects later guide steps
  // to unlock it. A free experiment has no guide to perform that transition.
  const configured = new WeakSet();
  let pointerSequence = 0, activePointer = null;
  addEventListener('pointerdown', () => { activePointer = ++pointerSequence; }, true);
  const releasePointer = () => { activePointer = null; };
  addEventListener('pointerup', releasePointer, true);
  addEventListener('pointercancel', releasePointer, true);
  addEventListener('blur', releasePointer);
  let previousLiquidState = '';
  const configureEquipment = () => {
    let dropper;
    const visit = item => {
      if (item.name === 'AcidBrownDropper' && item.isCreationComplete) dropper = item;
      if (item.isCreationComplete && !configured.has(item)) {
        if (item.name === 'AcidBrownDropper' && item.dripArea) {
          item.dripArea.interactive = true;
          item.dripArea.hitArea = item.dripArea.getLocalBounds().clone();
        }
        if (item.name === 'Match' && item.match && item.bg) {
          const strike = event => {
            event.stopPropagation();
            const gesture = activePointer, point = { x: event.data.global.x, y: event.data.global.y };
            const stick = main.execute(NBCommand.ADD_EQUIPMENT, { name: 'MatchStick', constructorAttribute: { autoLightOn: true } });
            stick.eqId = 'MatchStick';
            item.match.visible = false;
            stick.once('creationComplete', () => {
              const position = main.viewStack.toLocal(point);
              stick.x = position.x; stick.y = position.y; stick.disablePutFire = false;
              // A lazy asset load can finish after release or after another
              // apparatus was grabbed. Never start a drag for an old gesture.
              if (gesture !== null && gesture === activePointer) {
                event.target = stick; event.type = 'pointerdown'; event.capture = false;
                window.TouchEvent.simulateTouchDown(stick, event);
                stick.timer = Date.now(); stick.__globalPoint__ = { x: event.data.global.x, y: event.data.global.y };
                main.viewStack.needTouchUpAry.push(stick);
              }
              labSend('changed');
            });
          };
          item.match.removeListener('pointerdown', item.createMatch);
          item.match.on('pointerdown', strike);
          item.match.hitArea = item.match.getLocalBounds().clone();
          item.bg.interactive = true;
          item.bg.hitArea = item.bg.getLocalBounds().clone();
          item.bg.on('pointerdown', strike);
        }
        if (item.name === 'MatchStick') item.disablePutFire = false;
        configured.add(item);
      }
      item.children?.forEach(visit);
    };
    main.viewStack.eqChildren.forEach(visit);
    const liquid = dropper ? { volume: dropper.getCurrentCapacity().toFixed(2), capacity: dropper.getTotalCapacity().toFixed(2), inBottle: Boolean(dropper.addedBottle) } : null;
    const state = JSON.stringify(liquid);
    if (state !== previousLiquidState) { previousLiquidState = state; labSend('liquid', { liquid }); }
  };
  configureEquipment();
  // Newly added and restored apparatus finish loading asynchronously.
  const interactionTimer = setInterval(configureEquipment, 200);
  const equipment = [{ id: 'AlcoholBurner', name: '酒精灯' }, { id: 'ConicalFlask250ml', name: '锥形瓶' }, { id: 'LabSpoon', name: '药匙' }, { id: 'Match', name: '火柴' }, { id: 'WoodenStick', name: '木条' }];
  labSend('ready', { equipment });
  let addedCount = 0;
  window.labCommand = async ({ action, id, data, requestId, value }) => {
    if (action === 'snapshot') { const state = main.execute(NBCommand.GET_DATA); labSend('snapshot', { requestId, data: typeof state === 'string' ? JSON.parse(state) : state }); return; }
    if (action === 'restore') { if (!Array.isArray(data?.children) || data.children.length > 100) throw new Error('化学方案格式不正确。'); await restore(data); }
    if (action === 'add') {
      const descriptor = equipment.find(item => item.id === id);
      if (!descriptor) return;
      const item = main.execute(NBCommand.ADD_EQUIPMENT, { name: id });
      item.eqId = id;
      await new Promise((resolve, reject) => {
        if (item.isCreationComplete) { resolve(); return; }
        const timer = setTimeout(() => reject(new Error('器材加载超时，请重试。')), 15000);
        item.once('creationComplete', () => { clearTimeout(timer); resolve(); });
      });
      // Bare ADD_EQUIPMENT defaults to world (0, 0), outside a panned scene.
      // Place its visual center inside the current viewport, including zoom.
      const bounds = item.getBounds();
      const offset = addedCount++ % 4;
      const target = main.viewStack.toLocal(new PIXI.Point(main.W / 2 + (offset % 2 ? 100 : -100), main.H / 2 + (offset > 1 ? 100 : -50)));
      const center = main.viewStack.toLocal(new PIXI.Point(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2));
      item.x += target.x - center.x; item.y += target.y - center.y;
      configureEquipment();
      labSend('notice', { message: `已添加${descriptor.name}，位于画面中央附近，可拖动摆放。` });
    }
    if (action === 'clear') { await restore({ ...scene.chemData, children: [], magnifierData: [], microAniData: [] }); }
    if (action === 'pause') main.__sciversePaused ? main.run() : main.stop();
    if (action === 'pause') { main.__sciversePaused = !main.__sciversePaused; labSend('running', { running: !main.__sciversePaused }); main.setMuted(true); }
    if (action === 'zoom') main.execute(NBCommand.ZOOM_IN_OUT, { zoomValue: Math.min(4, Math.max(.1, main.viewStack.scale.x * value)) });
    if (action === 'delete') { const eq = main.viewStack.selectionLayer.selectedObj; if (eq?.length) main.execute(NBCommand.DELETE_EQUIPMENT, { eq }); }
    labSend('changed');
  };
  addEventListener('pagehide', () => { clearInterval(interactionTimer); main.stop(); }, { once: true });
})().catch(labFail);

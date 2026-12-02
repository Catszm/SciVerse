import { test, expect } from '@playwright/test';
import { addReagent, freshVessel, presets, solution, solveCircuit, transfer, type Circuit, type Chemistry } from '../src/science/freeLabModel';

test('自由电路按拓扑求解串并联、开路、短路与桥式电路', () => {
  const byName = (name: string) => presets.physics.find(p => p.name === name)!.scene() as Circuit;
  expect(solveCircuit(byName('开关与灯泡')).current).toBe(0);
  expect(solveCircuit(byName('串联电路')).current).toBeCloseTo(.15);
  const parallel = solveCircuit(byName('并联电路'));
  expect(parallel.current).toBeCloseTo(.45);
  expect(parallel.readings.load.current).toBeCloseTo(.3);
  expect(parallel.readings.load2.current).toBeCloseTo(.15);
  const series = byName('串联电路'); series.wires.push({ from: 'power:a', to: 'power:b' });
  expect(solveCircuit(series).error).toContain('短路');
  const bridge: Circuit = { kind: 'circuit', parts: [{ id: 'b', kind: 'battery', x: 100, y: 100, value: 6 }, ...['a', 'c', 'd', 'e', 'f'].map(id => ({ id, kind: 'resistor' as const, x: 100, y: 200, value: 10 }))], wires: [
    { from: 'b:b', to: 'a:a' }, { from: 'b:b', to: 'd:a' }, { from: 'a:b', to: 'c:a' }, { from: 'd:b', to: 'e:a' }, { from: 'c:b', to: 'b:a' }, { from: 'e:b', to: 'b:a' }, { from: 'f:a', to: 'a:b' }, { from: 'f:b', to: 'd:b' },
  ] };
  expect(solveCircuit(bridge).current).toBeCloseTo(.6);
  expect(solveCircuit(bridge).readings.f.current).toBeCloseTo(0);
  bridge.parts.push({ id: 'floating', kind: 'resistor', x: 100, y: 100, value: 10 });
  expect(solveCircuit(bridge).readings.floating.current).toBe(0);
});

test('溶液转移守恒、中和、过滤与蒸发有真实状态变化', () => {
  let scene: Chemistry = { kind: 'chemistry', vessels: [{ ...freshVessel('a', 'A'), water: 100, salt: 40, sand: 5, acid: 10 }, freshVessel('b', 'B')], selected: 'a', log: [] };
  scene = transfer(scene, 'b');
  expect(scene.vessels.reduce((sum, v) => sum + v.water, 0)).toBeCloseTo(100);
  expect(scene.vessels.reduce((sum, v) => sum + v.salt, 0)).toBeCloseTo(40);
  expect(scene.vessels[1].salt).toBeCloseTo(3.6);
  expect(scene.vessels[1].sand).toBe(0);
  scene = addReagent(scene, 'filter');
  expect(scene.vessels[0].sand).toBe(0);
  expect(solution(scene.vessels[0]).residue).toBeCloseTo(0);
  scene = { ...scene, vessels: [{ ...freshVessel('a', 'A'), water: 50, acid: 1 }], selected: 'a' };
  expect(solution(scene.vessels[0]).pH).toBeCloseTo(1.699);
  scene = addReagent(scene, 'base');
  expect(solution(scene.vessels[0]).pH).toBeCloseTo(7);
  expect(addReagent(scene, 'evaporate')).toEqual(scene);
  for (let i = 0; i < 8; i++) scene = addReagent(scene, 'heat');
  const before = scene.vessels[0]; scene = addReagent(scene, 'evaporate');
  expect(scene.vessels[0].water).toBe(before.water - 5);
  expect(scene.vessels[0].acid).toBe(before.acid);
});

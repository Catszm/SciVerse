import type { Values } from './types';

const ink = '#c7e7ee';
const cyan = '#5ce0f0';
const orange = '#ffc16b';
const green = '#80e1af';
export function LabVisual({ id, values: v }: { id: string; values: Values }) {
  let scene: React.ReactNode;
  switch (id) {
    case 'reflection': {
      const rad = v.angle * Math.PI / 180, x = 180 * Math.sin(rad), y = 180 * Math.cos(rad);
      scene = <><line x1="65" y1="255" x2="535" y2="255" stroke={ink} strokeWidth="6"/><path d="M65 261l-8 12m40-12-8 12m40-12-8 12m40-12-8 12m40-12-8 12m40-12-8 12m40-12-8 12m40-12-8 12m40-12-8 12m40-12-8 12m40-12-8 12m40-12-8 12m40-12-8 12m40-12-8 12m40-12-8 12" stroke={ink}/><line x1="300" y1="35" x2="300" y2="286" stroke={ink} strokeDasharray="7 7" opacity=".6"/><path d={`M${300-x} ${255-y}L300 255L${300+x} ${255-y}`} fill="none" stroke={cyan} strokeWidth="4"/><circle cx="300" cy="255" r="6" fill={orange}/><text x="313" y="44">法线</text><text x="79" y="300">平面镜</text><text x="95" y="93" fill={cyan}>入射光</text><text x="450" y="93" fill={cyan}>反射光</text><text x="250" y="215" textAnchor="end" fill={orange}>{v.angle}°</text><text x="350" y="215" fill={orange}>{v.angle}°</text></>;
      break;
    }
    case 'motion': {
      const s = v.speed*v.time, x=70+Math.min(s,100)*4.4;
      scene=<><text x="40" y="53">理想直线轨道</text><line x1="60" y1="238" x2="550" y2="238" stroke={ink} strokeWidth="3"/>{[0,25,50,75,100].map((n)=><g key={n}><line x1={70+n*4.4} y1="238" x2={70+n*4.4} y2="249" stroke={ink}/><text x={70+n*4.4} y="277" textAnchor="middle">{n} m</text></g>)}<path d={`M70 215H${x}`} stroke={cyan} strokeWidth="4" strokeDasharray="5 5"/><g transform={`translate(${x-27},173)`}><rect width="54" height="35" rx="8" fill={cyan}/><circle cx="11" cy="39" r="8" fill={ink}/><circle cx="43" cy="39" r="8" fill={ink}/><path d="M15 0L22-15H39L46 0" stroke={cyan} fill="none" strokeWidth="3"/></g><text x="300" y="110" className="lab-svg-value" textAnchor="middle">{s} m</text><text x="300" y="140" textAnchor="middle">{v.speed} m/s × {v.time} s</text></>;
      break;
    }
    case 'ohm': {
      const amps=v.voltage/v.resistance;
      scene=<><path d="M135 165V85H265m70 0H465V260H135V205" stroke={cyan} fill="none" strokeWidth="4"/><path d="M265 85l7-17 14 34 14-34 14 34 14-34 7 17" stroke={orange} fill="none" strokeWidth="4"/><line x1="112" y1="165" x2="158" y2="165" stroke={ink} strokeWidth="5"/><line x1="122" y1="205" x2="148" y2="205" stroke={ink} strokeWidth="5"/><circle cx="465" cy="174" r="31" fill="#142e41" stroke={ink} strokeWidth="3"/><text x="465" y="181" textAnchor="middle" fontSize="23">A</text><text x="300" y="49" textAnchor="middle">定值电阻 {v.resistance} Ω</text><text x="64" y="194" textAnchor="middle">{v.voltage} V</text><text x="300" y="177" textAnchor="middle" className="lab-svg-value">{amps.toFixed(2)} A</text><text x="300" y="310" textAnchor="middle">闭合电路 · I = U / R</text></>;
      break;
    }
    case 'dissolving': {
      const residue=Math.max(0,v.salt-v.water*.36), level=260-v.water*.64;
      scene=<><path d={`M188 ${level}H412V270H188Z`} fill={cyan} opacity=".25"/><path d="M180 65V280Q180 290 193 290H407Q420 290 420 280V65" stroke={ink} strokeWidth="4" fill="none"/>{[0,1,2,3,4].map(i=><line key={i} x1="397" y1={100+i*35} x2="418" y2={100+i*35} stroke={ink}/>)}{Array.from({length:18},(_,i)=><circle key={i} cx={204+(i*43)%190} cy={level+15+(i*29)%Math.max(15,265-level-15)} r="2.5" fill={cyan}/>)}{residue>0&&<path d={`M190 278Q250 ${278-Math.min(60,residue)} 300 272Q350 ${278-Math.min(60,residue)} 410 278V286H190Z`} fill={orange}/>}<text x="300" y="42" textAnchor="middle">20°C · 达到溶解平衡</text><text x="300" y="325" textAnchor="middle">{residue>0?'杯底有未溶解食盐':'杯底无剩余固体'}</text></>;
      break;
    }
    case 'filtration': {
      const sand=v.mixture!==1, salt=v.mixture!==0;
      scene=<><path d="M150 70H450L318 196V221H282V196Z" fill={cyan} opacity=".12" stroke={ink} strokeWidth="3"/><path d="M170 80L300 180L430 80" fill="none" stroke={orange} strokeWidth="3"/>{sand&&[0,1,2,3,4].map(i=><circle key={i} cx={275+i*12} cy={151+Math.abs(i-2)*-5} r="5" fill={orange}/>)}<path d="M215 239V300H385V239" fill="none" stroke={ink} strokeWidth="3"/><path d="M222 270H378V293H222Z" fill={cyan} opacity=".3"/><circle cx="300" cy="243" r="4" fill={cyan}/>{salt&&Array.from({length:12},(_,i)=><circle key={i} cx={235+(i*43)%130} cy={277+i%3*5} r="2" fill={cyan}/>)}<text x="52" y="145">普通滤纸</text><text x="439" y="175" fill={orange}>{sand?'滤渣：砂':'无滤渣'}</text><text x="410" y="285">{salt?'滤液：食盐水':'滤液：水'}</text><text x="300" y="40" textAnchor="middle">不溶性固体与液体的分离</text></>;
      break;
    }
    case 'indicator': {
      const colors=['#fb7185','#bb99f4','#67b5ff'];const color=v.indicator?colors[v.sample]:ink;
      scene=<><path d="M250 70V190L202 265Q190 290 215 290H385Q410 290 398 265L350 190V70" fill="none" stroke={ink} strokeWidth="4"/><path d="M238 221H362L391 268Q400 283 380 283H220Q200 283 209 268Z" fill={color} opacity=".65"/><path d="M246 70H354" stroke={ink} strokeWidth="4"/><path d="M292 83Q300 65 308 83Q315 98 300 105Q285 98 292 83" fill={v.indicator?'#bb99f4':'transparent'}/><text x="300" y="45" textAnchor="middle">紫色石蕊试液</text><text x="300" y="320" textAnchor="middle" fill={color}>{v.indicator?['红色 · 酸性','紫色 · 中性','蓝色 · 碱性'][v.sample]:'未加入指示剂'}</text></>;
      break;
    }
    case 'cells': {
      const plant=v.cell===0, chosen=v.part;const hi=(part:number)=>chosen===part?orange:green;
      scene=<><text x="300" y="35" textAnchor="middle">{plant?'绿色叶肉细胞':'动物细胞'} · 结构示意</text>{plant?<><rect x="157" y="60" width="286" height="235" rx="45" fill="#20483e" stroke={hi(3)} strokeWidth={chosen===3?7:4}/><rect x="168" y="71" width="264" height="213" rx="39" fill="none" stroke={hi(2)} strokeWidth="2"/><rect x="242" y="105" width="142" height="146" rx="33" fill="#82d5e6" opacity=".18"/>{[[205,108],[403,121],[200,231],[407,242]].map(([x,y],i)=><ellipse key={i} cx={x} cy={y} rx="12" ry="23" transform={`rotate(${i%2?30:-30} ${x} ${y})`} fill={hi(4)}/>)}</>:<ellipse cx="300" cy="178" rx="145" ry="112" fill="#204153" stroke={chosen===2?orange:cyan} strokeWidth={chosen===2?6:3}/>}<circle cx={plant?213:291} cy="178" r="28" fill={chosen===1?orange:'#b4a6ed'} opacity=".9"/><circle cx={plant?213:291} cy="178" r="9" fill="#6e579b"/><text x="300" y="328" textAnchor="middle" fill={orange}>{chosen===0?'选择右侧结构查看功能':(v.cell===1&&chosen>=3?'此细胞无该结构':['','细胞核','细胞膜','细胞壁','叶绿体'][chosen])}</text></>;
      break;
    }
    case 'microscope': {
      const zoom=Math.sqrt(v.eyepiece*v.objective/40), size=29*zoom;
      scene=<><defs><clipPath id="microscope-field"><circle cx="300" cy="176" r="124"/></clipPath></defs><circle cx="300" cy="176" r="134" fill="#284a5a"/><circle cx="300" cy="176" r="124" fill="#c0e0cc"/><g clipPath="url(#microscope-field)">{Array.from({length:11},(_,row)=>Array.from({length:15},(_,col)=><g key={`${row}-${col}`} transform={`translate(${300+(col-7)*size*1.9+(row%2)*size},${176+(row-5)*size*1.05})`}><rect x={-size*.9} y={-size*.49} width={size*1.8} height={size*.98} rx={size*.18} fill="#aad2ab" stroke="#407352" strokeWidth="2"/><circle r={size*.14} fill="#725784"/></g>))}</g><text x="300" y="30" textAnchor="middle">显微视野示意</text><text x="300" y="333" textAnchor="middle">{v.eyepiece}× 目镜 × {v.objective}× 物镜 = {v.eyepiece*v.objective}×</text></>;
      break;
    }
    default: {
      const rate=v.efficiency/100;const es=[v.energy,v.energy*rate,v.energy*rate*rate];
      scene=<><text x="300" y="38" textAnchor="middle">草 → 兔 → 狐 · 能量流动</text>{es.map((e,i)=><g key={i}><rect x={96+i*164} y={275-190*(e/v.energy)} width="80" height={190*(e/v.energy)} rx="6" fill={[green,cyan,orange][i]}/><text x={136+i*164} y={Math.max(65,260-190*(e/v.energy))} textAnchor="middle">{Number(e.toFixed(2))} kJ</text><text x={136+i*164} y="306" textAnchor="middle">{['草','兔','狐'][i]}</text></g>)}<line x1="70" y1="277" x2="555" y2="277" stroke={ink}/><text x="300" y="340" textAnchor="middle">假定每次传递效率 {v.efficiency}% · 柱高为线性比例</text></>;
    }
  }
  return <svg className="lab-visual" viewBox="0 0 600 360" role="img" aria-label={`${({reflection:'光的反射',motion:'匀速运动',ohm:'电路',dissolving:'食盐溶解',filtration:'过滤',indicator:'石蕊变色',cells:'细胞结构',microscope:'显微视野',energy:'能量传递'} as Record<string,string>)[id]}实验示意图`}><defs><pattern id="lab-grid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M30 0H0V30" fill="none" stroke="#376175" strokeWidth=".5" opacity=".35"/></pattern></defs><rect width="600" height="360" fill="url(#lab-grid)"/>{scene}</svg>;
}

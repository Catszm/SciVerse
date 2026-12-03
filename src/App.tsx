import { lazy, Suspense, useEffect } from 'react';
import { api } from './auth/api';
import { useState, createContext, useContext } from 'react';
import type { SiteConfig } from './tools/ToolPages';
import { useAuth } from './auth/AuthProvider';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { SubjectIcon } from './components/SubjectIcon';
import { assistantSubject, subjects, type Subject } from './data/subjects';
import { useTheme } from './theme/ThemeProvider';

const AccountPage = lazy(() => import('./auth/AccountPage').then(m => ({default: m.AccountPage})));
const EnglishPage = lazy(() => import('./english/PaperPage').then(m => ({default: m.PaperPage})));
const WorksheetPage = lazy(() => import('./english/WorksheetPage').then(m => ({default: m.WorksheetPage})));
const SciencePage = lazy(() => import('./science/SciencePage').then(m => ({default: m.SciencePage})));
const AssistantPage = lazy(() => import('./tools/ToolPages').then(m => ({default: m.AssistantPage})));
const AdminPage = lazy(() => import('./tools/ToolPages').then(m => ({default: m.AdminPage})));

const allDestinations = [...subjects, assistantSubject];
const SiteContext=createContext<Partial<SiteConfig>>({});
function configuredSubjects(config:Partial<SiteConfig>){return subjects.filter(s=>config.subjects?.[s.id]?.enabled!==false).map(s=>({...s,...config.subjects?.[s.id]}));}

function ThemeControls() {
  const { resolvedMode, setMode } = useTheme();
  return <button className="theme-toggle" aria-label={resolvedMode === 'dark' ? '切换浅色模式' : '切换深色模式'} onClick={() => setMode(resolvedMode === 'dark' ? 'light' : 'dark')}>{resolvedMode === 'dark' ? '☀ 浅色' : '☾ 深色'}</button>;
}

function Shell({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const config=useContext(SiteContext);
  const destinations=configuredSubjects(config);
  const isHome = location.pathname === '/';
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link className="brand" to="/" aria-label="科创宇宙首页">
          <span className="brand-symbol" aria-hidden="true"><span /></span>
          <span><strong>{config.title || '科创宇宙'}</strong><small>SCIVERSE</small></span>
        </Link>
        <div className="side-intro">{config.tagline??'让好奇心，成为你的超能力。'}</div>
        <nav aria-label="主导航" className="main-nav">
          <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}><span className="nav-home" aria-hidden="true">⌂</span><span>探索首页</span></NavLink>
          <p className="nav-caption">学科宇宙</p>
          {destinations.map((subject) => <NavLink key={subject.id} to={subject.path} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}><SubjectIcon name={subject.id} size={20} /><span>{subject.name}</span></NavLink>)}
          <p className="nav-caption nav-caption-second">学习工具</p>
          <NavLink to="/practice" className={({isActive})=>`nav-item ${isActive?'active':''}`}><span aria-hidden="true">▤</span><span>课堂练习册</span></NavLink>
          <NavLink to="/assistant" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}><SubjectIcon name="ai" size={20} /><span>AI 学习助手</span></NavLink>
        </nav>
        <div className="sidebar-foot"><span className="phase-dot" />比赛开发版 · 第三阶段</div>
      </aside>

      <div className="content-frame">
        <header className="topbar">
          <div className="mobile-brand"><Link to="/">{config.title || '科创宇宙'} <span>SCIVERSE</span></Link></div>
          <div className="breadcrumb">{config.title || '科创宇宙'} <span>/</span> {isHome ? '探索首页' : location.pathname === '/practice' ? '课堂练习册' : location.pathname === '/account' ? '个人中心' : location.pathname==='/admin'?'管理后台':allDestinations.find((item) => item.path === location.pathname)?.name ?? '页面'}</div>
          <div className="topbar-right"><ThemeControls /><Link className="account-link" to="/account" aria-label="个人中心">个人中心</Link></div>
        </header>
        <nav className="mobile-nav" aria-label="移动端主导航">
          <NavLink to="/" end>首页</NavLink>
          {[...destinations,assistantSubject].map((item) => <NavLink key={item.id} to={item.path}>{item.shortName}</NavLink>)}
          <NavLink to="/account">我的</NavLink>
        </nav>
        <main id="main-content" className="page-content" key={location.pathname}>{children}</main>
        <footer className="site-footer">{config.footer??'科创宇宙 · 重庆市第十八中学校「科技盒子」跨学科科创实践活动'}</footer>
      </div>
    </div>
  );
}

function SubjectCard({ subject }: { subject: Subject }) {
  return (
    <Link to={subject.path} className={`subject-card accent-${subject.color}`}>
      <div className="subject-card-top"><span className="icon-tile"><SubjectIcon name={subject.id} /></span><span className="card-enter" aria-hidden="true">↗</span></div>
      <span className="subject-kicker">{subject.kicker}</span>
      <h3>{subject.name}</h3>
      <p>{subject.description}</p>
      <div className="topic-tags">{subject.topics.slice(0, 2).map((topic) => <span key={topic}>{topic}</span>)}</div>
    </Link>
  );
}

function Home() {
  const {account} = useAuth();
  const config=useContext(SiteContext);
  const destinations=configuredSubjects(config);
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow"><span className="eyebrow-star">✦</span> 为好奇而建的学习宇宙</span>
          <h1>{config.heroTitle || '每一次探索，都有新的发现。'}</h1>
          <p>{config.heroText || '英语综合练习，物理、化学与生物实验。用一道题、一次观察，开始今天的探索。'}</p>
          <a href="#subjects" className="primary-link">探索学科</a>
        </div>
        <div className="hero-visual" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="planet"><span>✦</span></div><span className="orbit-point point-one" /><span className="orbit-point point-two" /><span className="orbit-point point-three" /></div>
      </section>

      {config.announcement && <p className="site-announcement">{config.announcement}</p>}<div className="welcome-line"><div><span className="section-label">探索地图</span><h2 id="subjects">选择今天的目的地</h2><p>四个学科，从思考到动手。</p></div><span className="count-label">{String(destinations.length).padStart(2,'0')} 个学科场馆</span></div>
      <section className="subject-grid" aria-labelledby="subjects">{destinations.map((subject) => <SubjectCard key={subject.id} subject={subject} />)}</section>

      <Link to="/practice" className="worksheet-entry"><div><span className="section-label">今日课堂 · 新练习已就绪</span><h2>把思考，写进答案里。</h2><p>5 篇时文阅读 · 8 组语法专项 · 整式与分式综合题，共 301 道。</p></div><span>打开课堂练习册 →</span></Link>
      <div className="home-bottom-grid">
        <section className="panel today-panel" aria-labelledby="today-title">
          <div className="panel-heading"><div><span className="section-label">今日灵感</span><h2 id="today-title">从这里开始</h2></div><span className="mini-badge">自由探索</span></div>
          <p className="panel-subtitle">任选一个方向进入场馆。登录后进入学科即可记录探索足迹与积分。</p>
          <div className="explore-list">
            {destinations.map(s=><Link key={s.id} to={s.path}><span className={`list-icon accent-${s.color}`}><SubjectIcon name={s.id} size={19}/></span><span><strong>进入{s.name}</strong><small>{s.topics.join(' · ')}</small></span><span aria-hidden="true">›</span></Link>)}
          </div>
        </section>
        <div className="right-stack">
          <Link to="/assistant" className="assistant-card"><div className="assistant-icon"><SubjectIcon name="ai" size={29} /></div><div><span className="section-label">学习伙伴</span><h2>AI 学习助手</h2><p>分析成绩、拆解问题，找到适合你的下一步。</p><span className="text-link">打开学习助手 <span aria-hidden="true">›</span></span></div></Link>
          <section className="panel growth-panel" aria-labelledby="growth-title"><div className="panel-heading"><div><span className="section-label">成长记录</span><h2 id="growth-title">你的学习足迹</h2></div></div><div className="growth-items"><div><strong>学习进度</strong><span>{account ? `已探索 ${account.exploredSubjects} / 4 学科` : '登录后显示'}</span></div><div><strong>最近记录</strong><span>{account?.recentRecords[0]?.subjectName ?? '暂无探索记录'}</span></div><div><strong>积分与成就</strong><span>{account ? `${account.points} 分 · ${account.achievements.length} 项成就` : '登录后显示'}</span></div></div></section>
        </div>
      </div>
    </>
  );
}

function SubjectPage({ subject }: { subject: Subject }) {
  const {account, visit} = useAuth();
  useEffect(() => { if(account && subject.id !== 'ai') void visit(subject.id).catch(() => {}); }, [account?.id, subject.id]);
  return (
    <div className={`subject-page accent-${subject.color}`}>
      <Link to="/" className="back-link">‹ 返回探索首页</Link>
      <section className="subject-hero panel"><span className="icon-tile large"><SubjectIcon name={subject.id} size={42} /></span><div><span className="section-label">{subject.kicker}</span><h1>{subject.name}</h1><p>{subject.description}</p></div><span className="status-pill">建设中 · 第一阶段已开放导航</span></section>
      <div className="subject-detail-grid"><section className="panel detail-panel"><span className="section-label">学习方向</span><h2>你将在这里探索</h2><div className="topic-list">{subject.topics.map((topic, index) => <div key={topic}><span>{String(index + 1).padStart(2, '0')}</span><strong>{topic}</strong></div>)}</div></section><section className="panel detail-panel"><span className="section-label">开发路线</span><h2>即将接入的交互</h2><ul className="planned-list">{subject.planned.map((item) => <li key={item}>{item}</li>)}</ul><p className="honest-note">当前页面用于确认导航、主题与移动端布局。学习交互会按项目计划逐阶段实现；未开放的功能不会计入成绩。</p></section></div>
    </div>
  );
}

function NotFound() {
  return <div className="simple-page"><section className="panel simple-panel"><span className="section-label">迷路了吗？</span><h1>这个星球还不存在</h1><p>你访问的页面暂时找不到。</p><Link className="secondary-link" to="/">返回探索首页</Link></section></div>;
}

export function App() {
  const [config,setConfig]=useState<Partial<SiteConfig>>({});
  const location=useLocation();
  useEffect(()=>{api<SiteConfig>('/site').then(setConfig).catch(()=>{})},[location.pathname]);
  return <SiteContext.Provider value={config}><div style={config.homeBackground?{'--home-background':`url("${config.homeBackground === '/images/lab-museum.png' ? '/images/lab-museum.webp' : config.homeBackground}")`} as React.CSSProperties:undefined}><Shell><Suspense fallback={<section className="panel simple-panel" role="status">正在打开学习空间…</section>}><Routes><Route path="/" element={<Home />} /><Route path="/english" element={<EnglishPage/>}/><Route path="/practice" element={<WorksheetPage/>}/>{configuredSubjects(config).filter(subject=>subject.id!=='english').map((subject) => <Route key={subject.id} path={subject.path} element={['physics','chemistry','biology'].includes(subject.id)?<SciencePage subject={subject}/>:<SubjectPage subject={subject} />} />)}<Route path="/assistant" element={<AssistantPage />} /><Route path="/admin" element={<AdminPage />} /><Route path="/account" element={<AccountPage />} /><Route path="/home" element={<Navigate to="/" replace />} /><Route path="*" element={<NotFound />} /></Routes></Suspense></Shell></div></SiteContext.Provider>;
}


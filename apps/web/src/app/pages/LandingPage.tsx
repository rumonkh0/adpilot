import React, { useEffect, useRef, useState } from 'react';
import { usePageMeta } from '../usePageMeta';

type ArticleKey = 'asus' | 'mdf' | 'ovijaan' | 'leadership';

interface ArticleData {
  tag: string;
  readTime: string;
  title: string;
  summary: string;
  meta: string;
  intro: React.ReactNode;
  sections: Array<{ heading: string; body: React.ReactNode }>;
}

const ARTICLES: Record<ArticleKey, ArticleData> = {
  asus: {
    tag: 'Case Breakdown',
    readTime: '5 min read',
    title: 'Expanding Market Share by 78%: Lessons from Scaling ASUS in Bangladesh',
    summary:
      'How aligning consumer research, sales-enabling collateral, and relentless channel consistency helped expand system business market share over four years.',
    meta: 'By Selim Badal • 5 min read',
    intro: (
      <p>
        In a competitive IT hardware market, louder advertising alone rarely builds durable market
        share. Expanding ASUS system business market share by{' '}
        <strong className="text-[#0F172A]">78% in four years</strong> came down to aligning three
        practical pillars:
      </p>
    ),
    sections: [
      {
        heading: '1. Research Before Reach',
        body: (
          <p>
            Ongoing customer research and demographic profiling let us identify unmet needs ahead of
            the curve—matching messaging and product focus to what buyers actually valued.
          </p>
        ),
      },
      {
        heading: '2. Sales-Enabling Collateral',
        body: (
          <p>
            Catalogs, product guides, and training brochures gave sales reps clear, simple language
            for complex hardware features, turning product knowledge into a measurable retail
            advantage.
          </p>
        ),
      },
      {
        heading: '3. Relentless Consistency',
        body: (
          <p>
            Compounding execution across launches, PR, digital, and consumer satisfaction delivered
            goal-surpassing results and commendations from mother brand executives.
          </p>
        ),
      },
    ],
  },
  mdf: {
    tag: 'Strategy & Budgets',
    readTime: '6 min read',
    title: 'Managing $1.3M in MDF Across 50+ Global IT Partners Without Wasting Spend',
    summary:
      'The vendor negotiation framework and allocation discipline behind finishing an average of 15% under budget while scaling campaign impact.',
    meta: 'By Selim Badal • 6 min read',
    intro: (
      <p>
        Market Development Funds (MDF) are one of the strongest growth levers in distribution
        marketing—provided they are managed with commercial rigor. Across 50+ exclusive global
        partners, our focus was maximizing impact while ending each year an average of{' '}
        <strong className="text-[#0F172A]">15% under budget</strong>.
      </p>
    ),
    sections: [
      {
        heading: '1. Consolidate & Negotiate',
        body: (
          <p>
            Building multi-year relationships with print, exhibition, and production vendors turned
            fragmented one-off jobs into predictable volume—driving stronger pricing and reliable
            quality.
          </p>
        ),
      },
      {
        heading: '2. Tie Every Dollar to a Launch Objective',
        body: (
          <p>
            Before approving campaign spend, every partner initiative was mapped to a clear product
            positioning, channel enablement, or demand-generation outcome.
          </p>
        ),
      },
      {
        heading: '3. Reinvest Discipline into High-Impact Moments',
        body: (
          <p>
            Cost efficiency isn&apos;t about shrinking ambition—it&apos;s about keeping budget ready
            when the highest-leverage launches arrive.
          </p>
        ),
      },
    ],
  },
  ovijaan: {
    tag: 'Brand Activation',
    readTime: '4 min read',
    title: "Why 'OviJaan' Won Best Activation: Inside Nationwide BTL Execution",
    summary:
      'Inside the Nokia OVI nationwide mobile internet activation awarded Best Activation 2010 by Bangladesh Brand Forum—and why field execution still wins.',
    meta: 'By Selim Badal • 4 min read',
    intro: (
      <p>
        <strong className="text-[#0F172A]">&ldquo;OVIJAAN&rdquo;</strong>—a nationwide mobile
        internet activation for Nokia OVI—earned the <em>Best Activation Award 2010</em> from
        Bangladesh Brand Forum because it turned an abstract digital concept into a hands-on
        nationwide experience.
      </p>
    ),
    sections: [
      {
        heading: 'The Core Principle',
        body: (
          <p>
            Great BTL activations don&apos;t just hand out flyers; they guide people through their
            first meaningful moment with a product. Disciplined promoter training, clear retail
            execution, and consistent field supervision made the difference at scale.
          </p>
        ),
      },
      {
        heading: 'Why It Still Matters',
        body: (
          <p>
            Even as marketing becomes more digital, structured real-world experiences still create
            disproportionate recall and trust.
          </p>
        ),
      },
    ],
  },
  leadership: {
    tag: 'Leadership',
    readTime: '5 min read',
    title: 'Leading a 30-Person Brand Team Across Creative, PR, Events & Digital',
    summary:
      'How to structure specialized sub-teams around one unified brand calendar so creative work stays sharp and every launch ships on time.',
    meta: 'By Selim Badal • 5 min read',
    intro: (
      <p>
        When a single brand department serves over 50 global IT partners across creative, events,
        digital, and PR, bottlenecks are the enemy. Leading a{' '}
        <strong className="text-[#0F172A]">30+ member team</strong> requires clarity over
        micromanagement.
      </p>
    ),
    sections: [
      {
        heading: '1. Clear Sub-Team Ownership',
        body: (
          <p>
            Specializing creative, event &amp; activation, digital, and PR functions lets each team
            sharpen its craft while sharing a single campaign brief and launch timeline.
          </p>
        ),
      },
      {
        heading: '2. Unified Brand Standards',
        body: (
          <p>
            Clear templates, approval checkpoints, and shared collateral libraries keep quality high
            without slowing down fast-moving product launches.
          </p>
        ),
      },
      {
        heading: '3. Connect Creative Work to Commercial Results',
        body: (
          <p>
            When designers, writers, and event managers see how their work lifts sales and market
            share, accountability becomes natural.
          </p>
        ),
      },
    ],
  },
};

const ARTICLE_ORDER: ArticleKey[] = ['asus', 'mdf', 'ovijaan', 'leadership'];

const PARTNER_BRANDS = [
  'ASUS',
  'Lenovo',
  'LG',
  'Sharp',
  'Brother',
  'Philips',
  'A4Tech',
  'Nokia',
  'Nestlé',
  'Grameenphone',
  'Standard Chartered',
];

const CORE_PILLARS = [
  'Strategic Marketing Plan',
  'Corporate Communications',
  'Product Positioning & Launch',
  'Trade & Event Activation',
  'PR & Media Relations',
  'Vendor Negotiations (saving 15% under-budget)',
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTACT_EMAIL = 'hello@selimbadal.com';

// Optional hero background image: place a photo in apps/web/public/hero.jpg and set '/hero.jpg' (or any URL).
const HERO_BG_IMAGE: string | null = null;

export function LandingPage(): React.ReactElement {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [activeArticle, setActiveArticle] = useState<ArticleKey | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2600);
  };

  usePageMeta({
    title: 'Selim Badal — Head of Brand Marketing & Thought Leadership',
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
  });

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!activeArticle) {
      document.body.style.overflow = '';
      return;
    }
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveArticle(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeArticle]);

  useEffect(() => {
    const elements = document.querySelectorAll<HTMLElement>('.landing-fade-section');
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('opacity-100', 'translate-y-0');
            entry.target.classList.remove('opacity-0', 'translate-y-4');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1 },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const handleNewsletterSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = emailInput.trim();
    if (!EMAIL_PATTERN.test(trimmed)) {
      setFeedback({
        type: 'error',
        message: 'Please enter a valid email address to subscribe.',
      });
      return;
    }

    setFeedback({
      type: 'success',
      message: `You're subscribed with ${trimmed}. Watch for the next weekly issue.`,
    });
    setEmailInput('');
    showToast('Welcome to the newsletter!');
  };

  const handleCopyEmail = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(CONTACT_EMAIL);
      } else {
        const tempInput = document.createElement('textarea');
        tempInput.value = CONTACT_EMAIL;
        tempInput.style.position = 'fixed';
        tempInput.style.opacity = '0';
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
      }
      showToast(`Copied ${CONTACT_EMAIL}`);
    } catch {
      showToast('Could not copy email');
    }
  };

  const handleModalSubscribeCta = () => {
    setActiveArticle(null);
    document.getElementById('hero-subscribe')?.scrollIntoView({ behavior: 'smooth' });
    window.setTimeout(() => {
      emailInputRef.current?.focus();
    }, 500);
  };

  const currentArticle = activeArticle ? ARTICLES[activeArticle] : null;
  const hasHeroBg = Boolean(HERO_BG_IMAGE) && !heroImgFailed;

  return (
    <div className="min-h-screen bg-[#FAF9F6] font-sans text-[#0F172A] antialiased selection:bg-[#F4A83A]/25 selection:text-[#0F172A]">
      {/* Sticky Navigation */}
      <header className="sticky top-0 z-40 w-full border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-20 max-w-6xl items-center justify-between px-5 sm:px-8">
          <a
            href="#hero-subscribe"
            className="text-xl font-bold tracking-[-0.03em] text-[#0F172A] transition-colors hover:text-[#B45309] sm:text-2xl"
          >
            Selim Badal<span className="text-[#F4A83A]">.</span>
          </a>

          <nav className="hidden items-center space-x-8 text-sm font-medium text-[#475569] md:flex">
            <a href="#insights" className="transition-colors hover:text-[#0F172A]">
              Insights
            </a>
            <a href="#about" className="transition-colors hover:text-[#0F172A]">
              About
            </a>
            <a href="#experience" className="transition-colors hover:text-[#0F172A]">
              Experience
            </a>
            <a href="#connect" className="transition-colors hover:text-[#0F172A]">
              Connect
            </a>
          </nav>

          <div className="flex items-center space-x-3">
            <a
              href="#hero-subscribe"
              className="hidden items-center rounded-full bg-[#0F172A] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors duration-200 hover:bg-[#F4A83A] hover:text-[#0F172A] sm:inline-flex"
            >
              Subscribe
            </a>
            <button
              type="button"
              aria-label="Toggle Menu"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="cursor-pointer rounded-lg p-2 text-[#0F172A] transition-colors hover:bg-slate-200/60 md:hidden"
            >
              <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.8"
                  d="M4 6h16M4 12h16M4 18h16"
                />
              </svg>
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="space-y-2 border-b border-[#CBD5E1] bg-[#FAF9F6] px-5 pb-5 pt-2 text-sm font-medium text-[#475569] md:hidden">
            <a
              href="#insights"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 hover:text-[#0F172A]"
            >
              Insights
            </a>
            <a
              href="#about"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 hover:text-[#0F172A]"
            >
              About
            </a>
            <a
              href="#experience"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 hover:text-[#0F172A]"
            >
              Experience
            </a>
            <a
              href="#connect"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 hover:text-[#0F172A]"
            >
              Connect
            </a>
            <a
              href="#hero-subscribe"
              onClick={() => setMobileMenuOpen(false)}
              className="mt-2 block rounded-full bg-[#0F172A] px-5 py-2.5 text-center font-semibold text-white"
            >
              Subscribe
            </a>
          </div>
        )}
      </header>

      <main>
        {/* Hero Section */}
        <section
          id="hero-subscribe"
          className="relative overflow-hidden bg-[#0F172A] pb-20 pt-16 text-center sm:pb-28 sm:pt-24"
        >
          {hasHeroBg && HERO_BG_IMAGE && (
            <>
              <img
                src={HERO_BG_IMAGE}
                alt=""
                aria-hidden="true"
                onError={() => setHeroImgFailed(true)}
                className="absolute inset-0 h-full w-full object-cover object-center opacity-40"
              />
              <div aria-hidden="true" className="absolute inset-0 bg-[#0F172A]/75" />
            </>
          )}

          <div className="relative mx-auto max-w-5xl px-5 sm:px-8">
            <div className="mb-8 inline-flex items-center rounded-full border border-[#F4A83A]/45 bg-white/10 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-[#F4A83A]">
              18+ Years in Brand Marketing &bull; Thought Leadership
            </div>

            <h1 className="mx-auto mb-6 max-w-4xl text-4xl font-bold leading-[1.08] tracking-[-0.03em] text-white sm:text-5xl md:text-6xl">
              18 Years of Building Brands.
              <span className="mt-1 block font-semibold text-[#F4A83A]">
                Now Sharing What Actually Works.
              </span>
            </h1>

            <p className="mx-auto mb-10 max-w-2xl text-base font-normal leading-relaxed text-slate-300 sm:text-lg md:text-xl">
              Weekly frameworks, campaign breakdowns, and candid lessons on brand strategy,
              positioning, and growth—for founders, leaders, and marketers.
            </p>

            <form
              onSubmit={handleNewsletterSubmit}
              className="mx-auto mb-4 flex max-w-lg flex-col gap-3 sm:flex-row"
              noValidate
            >
              <label htmlFor="landing-email-input" className="sr-only">
                Email address
              </label>
              <input
                ref={emailInputRef}
                id="landing-email-input"
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="Enter your email address"
                className="flex-1 rounded-full border border-white/20 bg-white px-5 py-3.5 text-sm text-[#0F172A] shadow-sm transition-all placeholder:text-slate-400 focus:border-[#F4A83A] focus:outline-none focus:ring-2 focus:ring-[#F4A83A]/40 sm:text-base"
              />
              <button
                type="submit"
                className="cursor-pointer whitespace-nowrap rounded-full bg-[#F4A83A] px-7 py-3.5 text-sm font-bold text-[#0F172A] shadow-lg shadow-[#F4A83A]/20 transition-colors duration-200 hover:bg-[#E69A2A] sm:text-base"
              >
                Join the Newsletter
              </button>
            </form>

            {feedback && (
              <div
                className={`mx-auto mb-3 max-w-lg rounded-xl border px-4 py-3 text-sm font-medium ${
                  feedback.type === 'success'
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-red-400/40 bg-red-500/15 text-red-200'
                }`}
              >
                {feedback.message}
              </div>
            )}

            <p className="text-xs text-slate-400 sm:text-sm">
              Practical brand strategy notes sent weekly. Zero spam. Unsubscribe anytime.
            </p>
          </div>
        </section>

        {/* Track Record / Authority Bar */}
        <section className="landing-fade-section translate-y-4 border-y border-[#E69A2A] bg-[#F4A83A] py-12 opacity-0 transition-all duration-700 ease-out sm:py-16">
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-4">
              <div className="rounded-2xl border border-[#0F172A]/10 bg-white p-6 shadow-sm sm:p-7">
                <div className="mb-2 text-3xl font-bold tracking-[-0.03em] text-[#0F172A] sm:text-4xl">
                  18+ Years
                </div>
                <div className="text-sm font-medium text-[#475569]">
                  Brand Marketing Leadership
                </div>
              </div>
              <div className="rounded-2xl border border-[#0F172A]/10 bg-white p-6 shadow-sm sm:p-7">
                <div className="mb-2 text-3xl font-bold tracking-[-0.03em] text-[#B45309] sm:text-4xl">
                  78%
                </div>
                <div className="text-sm font-medium text-[#475569]">
                  ASUS System Market Share Growth in 4 yrs
                </div>
              </div>
              <div className="rounded-2xl border border-[#0F172A]/10 bg-white p-6 shadow-sm sm:p-7">
                <div className="mb-2 text-3xl font-bold tracking-[-0.03em] text-[#0F172A] sm:text-4xl">
                  $1.3M
                </div>
                <div className="text-sm font-medium text-[#475569]">
                  Annual MDF Managed across 50+ Partners
                </div>
              </div>
              <div className="rounded-2xl border border-[#0F172A]/10 bg-white p-6 shadow-sm sm:p-7">
                <div className="mb-2 text-3xl font-bold tracking-[-0.03em] text-[#0F172A] sm:text-4xl">
                  30+
                </div>
                <div className="text-sm font-medium text-[#475569]">
                  Multi-Disciplinary Team Members Led
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-700 bg-[#0F172A] px-6 py-6 text-center shadow-md">
              <p className="mb-4 text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
                Brands &amp; Partners Worked Across
              </p>
              <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 text-sm font-semibold tracking-[-0.01em] text-white/90">
                {PARTNER_BRANDS.map((brand, idx) => (
                  <React.Fragment key={brand}>
                    {idx > 0 && <span className="text-[#F4A83A]">&bull;</span>}
                    <span>{brand}</span>
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Start Here / Pillar Insights Section */}
        <section
          id="insights"
          className="landing-fade-section translate-y-4 bg-white py-14 opacity-0 transition-all duration-700 ease-out sm:py-20"
        >
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#B45309]">
                  Start Here
                </p>
                <h2 className="text-3xl font-bold tracking-[-0.025em] text-[#0F172A] sm:text-4xl">
                  Pillar Insights &amp; Breakdowns
                </h2>
              </div>
              <p className="max-w-sm text-sm text-[#475569]">
                Click any card to open the full interactive breakdown and key takeaways.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {ARTICLE_ORDER.map((key) => {
                const article = ARTICLES[key];
                return (
                  <article
                    key={key}
                    onClick={() => setActiveArticle(key)}
                    className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-slate-200 border-t-4 border-t-[#F4A83A] bg-[#FAF9F6] p-7 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:p-8"
                  >
                    <div>
                      <div className="mb-5 flex items-center justify-between gap-3">
                        <span className="rounded-full border border-[#F4A83A]/50 bg-[#F4A83A]/20 px-3 py-1 text-xs font-semibold text-[#0F172A]">
                          {article.tag}
                        </span>
                        <span className="text-xs font-medium text-[#475569]">
                          {article.readTime}
                        </span>
                      </div>
                      <h3 className="mb-3 text-xl font-bold leading-snug tracking-[-0.02em] text-[#0F172A] transition-colors group-hover:text-[#B45309] sm:text-2xl">
                        {article.title}
                      </h3>
                      <p className="mb-6 text-sm leading-relaxed text-[#475569] sm:text-base">
                        {article.summary}
                      </p>
                    </div>
                    <div className="flex items-center border-t border-[#E2E8F0] pt-4 text-sm font-semibold text-[#0F172A] transition-colors group-hover:text-[#B45309]">
                      Read breakdown
                      <svg
                        className="ml-1.5 h-4 w-4 transition-transform group-hover:translate-x-1"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M17 8l4 4m0 0l-4 4m4-4H3"
                        />
                      </svg>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* About Selim & Experience Section */}
        <section
          id="about"
          className="landing-fade-section translate-y-4 border-y border-slate-200 bg-slate-100 py-14 opacity-0 transition-all duration-700 ease-out sm:py-20"
        >
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-start gap-10 px-5 sm:px-8 lg:grid-cols-12 lg:gap-12">
            <div className="lg:col-span-7">
              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#B45309]">
                About Selim
              </p>
              <h2 className="mb-6 text-3xl font-bold leading-tight tracking-[-0.025em] text-[#0F172A] sm:text-4xl">
                Strategy anchored in real market execution, not just slide decks.
              </h2>

              <div className="mb-10 space-y-4 text-base leading-relaxed text-[#475569]">
                <p>
                  Since March 2012, I have headed the Brand Department at{' '}
                  <strong className="font-semibold text-[#0F172A]">Global Brand PLC</strong>, leading
                  a 30-member team responsible for brand management, advertising, corporate
                  communications, PR, digital marketing, sales collateral, and nationwide
                  exhibitions across 50+ global IT brand partners.
                </p>
                <p>
                  Earlier in my career (2007–2011), I served as Brand Supervisor at{' '}
                  <strong className="font-semibold text-[#0F172A]">
                    Bitopi Advertising Ltd &amp; Spotligh Event Mgt
                  </strong>{' '}
                  (a Leo Burnett affiliate), directing ATL, BTL, retail trade promotions, and
                  large-scale activations for marquee brands including Nokia, Grameenphone, Standard
                  Chartered Bank, and Nestl&eacute;.
                </p>
              </div>

              <div id="experience" className="scroll-mt-28 space-y-5">
                <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-[#0F172A]">
                  Career Highlights
                </h3>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="mb-2 flex flex-col justify-between gap-1 sm:flex-row sm:items-center">
                    <h4 className="text-lg font-bold tracking-[-0.015em] text-[#0F172A]">
                      Head of Brand Marketing
                    </h4>
                    <span className="w-fit rounded-full bg-[#F4A83A]/25 px-3 py-1 text-xs font-semibold text-[#0F172A]">
                      March 2012 – Present
                    </span>
                  </div>
                  <p className="mb-2 text-sm font-medium text-slate-700">Global Brand PLC</p>
                  <p className="text-sm leading-relaxed text-[#475569]">
                    Directing nearly $1.3M in annual MDF across 50+ global IT brands (ASUS, Lenovo,
                    LG, Sharp, Brother, Philips, A4Tech), consistently finishing an average of 15%
                    under budget through disciplined vendor negotiation.
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="mb-2 flex flex-col justify-between gap-1 sm:flex-row sm:items-center">
                    <h4 className="text-lg font-bold tracking-[-0.015em] text-[#0F172A]">
                      Brand Supervisor
                    </h4>
                    <span className="w-fit rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
                      2007 – 2011
                    </span>
                  </div>
                  <p className="mb-2 text-sm font-medium text-slate-700">
                    Bitopi Advertising Ltd &amp; Spotligh Event Mgt (Leo Burnett Affiliate)
                  </p>
                  <p className="text-sm leading-relaxed text-[#475569]">
                    Supervised 360&deg; ATL/BTL campaigns, retail trade marketing, and nationwide
                    events for Nokia, Grameenphone, Standard Chartered Bank, and Nestl&eacute;.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Column: Executive Profile Card */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl bg-[#0F172A] p-8 text-white shadow-lg">
                <div className="mb-7 flex items-center gap-4 border-b border-white/20 pb-6">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#F4A83A]/50 bg-[#F4A83A]/15">
                    <span className="text-xl font-bold tracking-[-0.03em] text-[#F4A83A]">SB</span>
                  </div>
                  <div>
                    <h3 className="text-xl font-bold tracking-[-0.02em]">Selim Badal</h3>
                    <p className="text-sm text-slate-300">Executive Profile</p>
                  </div>
                </div>

                <div className="mb-7">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#F4A83A]">
                    Core Pillars
                  </p>
                  <ul className="space-y-2.5 text-sm text-slate-200">
                    {CORE_PILLARS.map((pillar) => (
                      <li key={pillar} className="flex items-start gap-2.5">
                        <span className="mt-0.5 text-[#F4A83A]">&bull;</span>
                        <span>{pillar}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mb-7 border-t border-white/20 pt-6">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#F4A83A]">
                    Education
                  </p>
                  <div className="space-y-3 text-sm">
                    <div>
                      <p className="font-semibold text-white">MDP in Brand Management</p>
                      <p className="text-slate-300">IBA, Dhaka University</p>
                    </div>
                    <div>
                      <p className="font-semibold text-white">
                        BBA &amp; Executive MBA in Marketing
                      </p>
                      <p className="text-slate-300">University of Asia Pacific (UAP)</p>
                    </div>
                  </div>
                </div>

                <div className="border-t border-white/20 pt-6">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#F4A83A]">
                    Recognition
                  </p>
                  <div className="rounded-xl border border-white/20 bg-white/5 p-4">
                    <p className="text-sm font-semibold text-white">
                      &ldquo;OVIJAAN&rdquo; — Best Activation Award 2010
                    </p>
                    <p className="mt-1 text-xs text-slate-300">Bangladesh Brand Forum</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Speaking, Advisory & Connect Footer */}
        <section
          id="connect"
          className="landing-fade-section translate-y-4 bg-[#0F172A] py-20 text-white opacity-0 transition-all duration-700 ease-out sm:py-24"
        >
          <div className="mx-auto max-w-4xl px-5 text-center sm:px-8">
            <p className="mb-4 text-xs font-semibold uppercase tracking-[0.12em] text-[#F4A83A]">
              Speaking, Advisory &amp; Connect
            </p>
            <h2 className="mb-5 text-3xl font-bold tracking-[-0.03em] sm:text-5xl">
              Let&rsquo;s Connect.
            </h2>
            <p className="mx-auto mb-10 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Available for keynote speaking, brand strategy advisory, and thoughtful collaborations
              with founders and marketing teams.
            </p>

            <div className="mb-9 inline-flex flex-col items-center gap-3 rounded-2xl border border-white/25 bg-white/5 p-2 sm:flex-row sm:rounded-full sm:pl-6">
              <span className="px-2 py-1 text-base font-medium text-white sm:text-lg">
                {CONTACT_EMAIL}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyEmail()}
                className="flex cursor-pointer items-center gap-2 rounded-xl bg-[#F4A83A] px-5 py-2.5 text-sm font-bold text-[#0F172A] transition-colors hover:bg-[#E69A2A] sm:rounded-full"
              >
                <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
                  />
                </svg>
                <span>Copy Email</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-4">
              <a
                href="#connect"
                className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-[#F4A83A] hover:text-white"
              >
                <svg className="h-4 w-4 fill-current" viewBox="0 0 24 24">
                  <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z" />
                </svg>
                LinkedIn Profile
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/20 bg-[#0B1120] py-8 text-slate-400">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 text-xs sm:flex-row sm:px-8 sm:text-sm">
          <p>&copy; 2026 selimbadal.com &mdash; Selim Badal</p>
          <a href="#hero-subscribe" className="font-medium transition-colors hover:text-white">
            Back to top &uarr;
          </a>
        </div>
      </footer>

      {/* Interactive Article Reader Modal */}
      {currentArticle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="landing-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveArticle(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/70 p-4 backdrop-blur-sm sm:p-6"
        >
          <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[#CBD5E1] bg-[#FAF9F6] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#CBD5E1] bg-white px-6 py-5 sm:px-8">
              <span className="rounded-full border border-[#F4A83A]/50 bg-[#F4A83A]/20 px-3 py-1 text-xs font-semibold text-[#0F172A]">
                {currentArticle.tag}
              </span>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setActiveArticle(null)}
                className="cursor-pointer rounded-full p-2 text-[#475569] transition-colors hover:bg-slate-100 hover:text-[#0F172A]"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <div className="space-y-5 overflow-y-auto px-6 py-8 sm:px-10">
              <h2
                id="landing-modal-title"
                className="text-2xl font-bold leading-snug tracking-[-0.025em] text-[#0F172A] sm:text-3xl"
              >
                {currentArticle.title}
              </h2>
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#475569]">
                {currentArticle.meta}
              </p>
              <div className="border-t border-[#CBD5E1]" />
              <div className="space-y-4 text-sm leading-relaxed text-[#475569] sm:text-base">
                {currentArticle.intro}
                {currentArticle.sections.map((section) => (
                  <React.Fragment key={section.heading}>
                    <h4 className="pt-2 text-lg font-bold text-[#0F172A]">{section.heading}</h4>
                    {section.body}
                  </React.Fragment>
                ))}
              </div>

              <div className="mt-8 rounded-2xl border border-[#CBD5E1] bg-white p-6 text-center">
                <p className="mb-1 text-lg font-bold tracking-[-0.02em] text-[#0F172A]">
                  Enjoyed this breakdown?
                </p>
                <p className="mb-4 text-sm text-[#475569]">
                  Get one practical brand strategy note every week.
                </p>
                <button
                  type="button"
                  onClick={handleModalSubscribeCta}
                  className="cursor-pointer rounded-full bg-[#F4A83A] px-6 py-2.5 text-sm font-bold text-[#0F172A] transition-colors hover:bg-[#E69A2A]"
                >
                  Subscribe to the Newsletter
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      <div
        role="status"
        aria-live="polite"
        className={`fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-[#0F172A] px-5 py-3 text-sm font-medium text-white shadow-xl transition-all duration-200 ${
          toastMessage ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0'
        }`}
      >
        <svg className="h-4 w-4 text-[#F4A83A]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2.2"
            d="M5 13l4 4L19 7"
          />
        </svg>
        <span>{toastMessage ?? ''}</span>
      </div>
    </div>
  );
}

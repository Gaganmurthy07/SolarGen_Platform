import { useState } from 'react';
import { ChevronDown, ShieldCheck, MessageSquareText, ArrowRight } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AGREEMENT_YEARS,
  CONSUMPTION_MODES,
  CUSTOMER_FAQS,
  CUSTOMER_SMART_PROTECTION,
  TICKET_SIZES_KW,
  calculateTicketMetrics,
  formatIndianLakhs,
  formatInrCompact,
  type ConsumptionModeId,
  type PathwayId,
} from '../data/solarEconomics';

export function CalculatorSection() {
  const [selectedKw, setSelectedKw] = useState<number>(5);
  const [selectedMode, setSelectedMode] = useState<ConsumptionModeId>('self_consume');

  const ticket = calculateTicketMetrics(selectedKw);
  const activeMode =
    CONSUMPTION_MODES.find((m) => m.id === selectedMode) ?? CONSUMPTION_MODES[0];

  return (
    <section
      id="calculator"
      className="border-t border-border-hairline bg-sage/55 py-14 md:py-16"
    >
      <div className="mx-auto max-w-[1200px] px-6">
        <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-semibold tracking-wide text-ochre">
              Estimate Your Share &amp; Returns
            </p>
            <h2 className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-ink">
              Pick a solar size and how you want to benefit.
            </h2>
          </div>
          <p className="text-xs font-medium text-ink-subtle tabular-nums">
            1,500 units / kW / year · {AGREEMENT_YEARS}-year plant life
          </p>
        </div>

        <div className="mt-8 rounded-2xl border border-border-hairline bg-surface p-6 md:p-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <p className="text-xs font-semibold tracking-wide text-ink-subtle">
                1. Choose Solar Capacity
              </p>
              <div
                role="group"
                aria-label="Select solar capacity in kW"
                className="mt-3 flex flex-wrap gap-2"
              >
                {TICKET_SIZES_KW.map((kw) => {
                  const active = kw === selectedKw;
                  return (
                    <button
                      key={kw}
                      type="button"
                      onClick={() => setSelectedKw(kw)}
                      aria-pressed={active}
                      className={`rounded-lg px-3.5 py-2 font-mono text-sm font-medium tabular-nums transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
                        active
                          ? 'bg-forest text-white'
                          : 'border border-border-hairline bg-canvas text-ink hover:border-forest/60'
                      }`}
                    >
                      {kw} kW
                    </button>
                  );
                })}
              </div>

              <div className="mt-6 grid grid-cols-3 gap-4 border-t border-border-hairline pt-5 tabular-nums">
                <div>
                  <p className="text-xs text-ink-subtle">Share Cost</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-ink">
                    {formatIndianLakhs(ticket.investmentLakhs)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-ink-subtle">Annual Output</p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-forest">
                    {ticket.annualUnitsKwh.toLocaleString('en-IN')} kWh
                  </p>
                </div>
                <div>
                  <p className="text-xs text-ink-subtle">
                    {selectedMode === 'self_consume' ? 'Est. Yearly Savings' : 'Est. Yearly Payout'}
                  </p>
                  <p className="mt-1 font-mono text-xl sm:text-2xl font-semibold text-ochre">
                    {selectedMode === 'self_consume'
                      ? formatInrCompact(ticket.illustrativeAnnualBillSavingsInr)
                      : `${formatInrCompact(ticket.illustrativeAnnualDividendMinInr)}–${formatInrCompact(ticket.illustrativeAnnualDividendMaxInr)}`}
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 lg:border-l lg:border-border-hairline lg:pl-8">
              <p className="text-xs font-semibold tracking-wide text-ink-subtle">
                2. Choose How You Use It
              </p>
              <div
                role="tablist"
                aria-label="Solar benefit modes"
                className="mt-3 flex flex-wrap gap-2"
              >
                {CONSUMPTION_MODES.map((mode) => {
                  const active = mode.id === selectedMode;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedMode(mode.id)}
                      className={`rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest ${
                        active
                          ? 'bg-ink text-white'
                          : 'border border-border-hairline bg-canvas text-ink-muted hover:text-ink'
                      }`}
                    >
                      {mode.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 border-t border-border-hairline pt-4">
                <p className="text-sm leading-relaxed text-ink-muted">
                  {activeMode.summary}
                </p>
                <p className="mt-2 font-mono text-xs font-medium text-forest">
                  {activeMode.payoutCadence}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const CUSTOMER_STEPS = [
  { step: '01', title: 'Choose Your Path', detail: 'Invest in solar, rent out your roof, or buy clean power.' },
  { step: '02', title: 'Quick Verification', detail: 'Share basic ID, bill details & rooftop photos in minutes.' },
  { step: '03', title: 'Site Check & Setup', detail: 'A verified SolarGen technician visits and handles installation.' },
  { step: '04', title: 'Track & Earn', detail: 'Monitor solar units & dividends—or fixed monthly rent payouts.' },
];

export function TrustAndFaqSection({
  onSelectPathAndScroll,
}: {
  onSelectPathAndScroll: (id: PathwayId) => void;
}) {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <>
      <section id="how-it-works" className="border-t border-border-hairline bg-canvas py-14 md:py-16">
        <div className="mx-auto max-w-[1200px] px-6">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="text-xs font-semibold tracking-wide text-forest">
                How It Works
              </p>
              <h2 className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-ink">
                Hassle-free from setup to payouts.
              </h2>

              <ol className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {CUSTOMER_STEPS.map((s) => (
                  <li
                    key={s.step}
                    className="rounded-xl border border-border-hairline bg-surface p-4"
                  >
                    <span className="font-mono text-xs font-semibold text-forest tabular-nums">
                      {s.step}
                    </span>
                    <h3 className="mt-1 font-display text-base font-semibold text-ink">
                      {s.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-ink-muted">{s.detail}</p>
                  </li>
                ))}
              </ol>

              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border-hairline bg-surface p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-forest">
                    <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                    <span>24/7 AI Assistant (AveonRush)</span>
                  </div>
                  <p className="mt-1.5 text-xs text-ink-muted">
                    Recommends your ideal kW size, checks roof sunlight from photos, and answers questions in your language.
                  </p>
                </div>
                <div className="rounded-xl border border-border-hairline bg-ink p-4 text-white">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>6-Agent Smart Protection</span>
                  </div>
                  <p className="mt-1.5 text-xs text-white/80">
                    Six automated energy agents protect voltage, manage batteries, and maximize your daily solar savings.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="relative aspect-4/3 w-full overflow-hidden rounded-2xl border border-border-hairline bg-sage">
                {!imgFailed ? (
                  <img
                    src="/src/assets/images/solargen_site_inspection_1795094964948.jpg"
                    alt="Verified SolarGen technician inspecting rooftop solar panels"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-sage text-sm font-medium text-forest">
                    Verified SolarGen Site Inspection
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="mt-10 rounded-2xl border border-border-hairline bg-surface p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border-hairline pb-3">
              <h3 className="font-display text-lg font-semibold text-ink">
                How Our 6 Smart-Grid Agents Protect Your Solar Output
              </h3>
              <span className="text-xs text-ink-subtle">Automated reliability behind every plant</span>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {CUSTOMER_SMART_PROTECTION.map((item, idx) => (
                <div key={item.id} className="flex items-start gap-2.5">
                  <span className="font-mono text-xs font-semibold text-forest tabular-nums pt-0.5">
                    0{idx + 1}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">{item.name}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                      {item.customerBenefit}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="faq" className="border-t border-border-hairline bg-sage/35 py-14 md:py-16">
        <div className="mx-auto max-w-[1200px] px-6">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="text-xs font-semibold tracking-wide text-ochre">FAQ</p>
              <h2 className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-ink">
                Common questions.
              </h2>
            </div>

            <div className="lg:col-span-8 divide-y divide-border-hairline border-y border-border-hairline">
              {CUSTOMER_FAQS.map((faq, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={faq.question} className="py-3.5">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 py-1 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest rounded-sm"
                    >
                      <span className="font-display text-base font-medium text-ink">
                        {faq.question}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-forest' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className="pt-2 pb-1 pr-6 text-sm leading-relaxed text-ink-muted"
                        >
                          {faq.answer}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-border-hairline bg-surface py-10">
        <div className="mx-auto max-w-[1200px] px-6 flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <span className="font-display text-lg font-semibold text-ink">SolarGen</span>
            <p className="mt-1 text-xs text-ink-muted">
              © 2026 SolarGen · Clear paths into solar energy.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm text-ink-muted">
            <button
              type="button"
              onClick={() => onSelectPathAndScroll('invest')}
              className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
            >
              <span>Invest</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onSelectPathAndScroll('rent')}
              className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
            >
              <span>Rent</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onSelectPathAndScroll('buy')}
              className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
            >
              <span>Buy</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <a href="#calculator" className="hover:text-ink">
              Estimate Returns
            </a>
            <a href="#faq" className="hover:text-ink">
              FAQ
            </a>
          </div>
        </div>
      </footer>
    </>
  );
}

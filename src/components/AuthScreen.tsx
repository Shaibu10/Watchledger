import React, { useState } from 'react';
import { ShieldCheck, Clock, FileSpreadsheet, ArrowRight } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';

const HERO_IMAGE = '/src/assets/images/auth_campus_atrium_1798054609132.jpg';

export function AuthScreen() {
  const [signingIn, setSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  async function handleSignIn() {
    setErrorMsg(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in right now.';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMsg('Sign-in did not complete. Please try again with your Google account.');
      }
      setSigningIn(false);
    }
  }

  return (
    <div className="min-h-screen bg-white grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Left Architectural Image Panel */}
      <div className="relative hidden lg:flex lg:col-span-7 bg-[#0F1E33] overflow-hidden">
        {!imageFailed ? (
          <img
            src={HERO_IMAGE}
            alt="Modern examination hall and campus security atrium at dusk"
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-[#0F1E33] via-[#1E3A5F] to-[#152A45]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#09121F]/90 via-[#0F1E33]/45 to-transparent" />
        <div className="relative z-10 mt-auto p-12 max-w-2xl">
          <p className="font-display text-sm font-medium tracking-wide text-slate-300 mb-3">
            WatchLedger
          </p>
          <h2 className="font-display text-3xl xl:text-4xl font-semibold text-white leading-tight [text-wrap:balance] mb-4">
            Every invigilation shift accounted for, verified, and ready for payday.
          </h2>
          <p className="text-base text-slate-300 leading-relaxed max-w-xl">
            Manage guard rosters, lock hourly rates per shift, track overnight coverage and overtime, and generate auditable monthly payroll reports in minutes.
          </p>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="lg:col-span-5 flex flex-col justify-between px-8 py-10 sm:px-14 lg:px-16 bg-[#FFFFFF]">
        <div className="flex items-center justify-between">
          <span className="font-display text-lg font-bold tracking-tight text-[#0F172A]">
            WatchLedger
          </span>
        </div>

        <div className="my-12 max-w-sm w-full mx-auto lg:mx-0">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#0F172A] [text-wrap:balance] mb-3">
            Security Shift &amp; Payroll Ledger
          </h1>
          <p className="text-sm text-[#475569] leading-relaxed mb-8">
            Sign in with your Google account to access your private roster, logged invigilation hours, and monthly payroll reports.
          </p>

          <div className="space-y-4 border-t border-b border-[#E2E8F0] py-6 mb-8">
            <div className="flex items-start gap-3">
              <Clock className="w-4 h-4 text-[#1E3A5F] mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-[#0F172A]">Shift &amp; overnight tracking</p>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Automatic break deductions, overnight hours, and overtime rules.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-[#1E3A5F] mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-[#0F172A]">Auditable hourly rates</p>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Each shift snapshots the exact hourly rate so past payouts never drift.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <FileSpreadsheet className="w-4 h-4 text-[#1E3A5F] mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-[#0F172A]">Monthly payroll reports</p>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Finalize draft runs, mark individual guards paid, export CSV or print.
                </p>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="mb-4 p-3 text-xs text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            onClick={handleSignIn}
            disabled={signingIn}
            className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-medium text-white bg-[#1E3A5F] hover:bg-[#152A45] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
          >
            <span>{signingIn ? 'Opening Google Sign-In…' : 'Continue with Google'}</span>
            {!signingIn && <ArrowRight className="w-4 h-4" />}
          </button>

          <p className="text-xs text-[#64748B] mt-4">
            Data is stored privately per coordinator account with verified authentication.
          </p>
        </div>

        <div className="text-xs text-[#64748B]">
          WatchLedger · Invigilation Operations
        </div>
      </div>
    </div>
  );
}

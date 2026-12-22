import { LogIn, LogOut } from 'lucide-react';
import type { ActiveNav } from '../types';

interface HeaderProps {
  activeNav: ActiveNav;
  savedCount: number;
  docsCount: number;
  hasActiveDraft: boolean;
  userEmail: string | null;
  authReady: boolean;
  isSigningIn?: boolean;
  onNavigate: (nav: ActiveNav) => void;
  onNewDraft: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function Header({
  activeNav,
  savedCount,
  docsCount,
  hasActiveDraft,
  userEmail,
  authReady,
  isSigningIn = false,
  onNavigate,
  onNewDraft,
  onSignIn,
  onSignOut,
}: HeaderProps) {
  return (
    <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-[1240px] items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => onNavigate('editor')}
          className="text-base font-semibold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer"
        >
          TailorFit CV
        </button>

        <nav className="flex items-center gap-5 text-sm font-medium text-ink-muted sm:gap-6">
          <button
            type="button"
            onClick={() => onNavigate('editor')}
            className={`cursor-pointer whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
              activeNav === 'editor'
                ? 'border-accent text-ink'
                : 'border-transparent hover:text-ink'
            }`}
          >
            Editor
          </button>
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className={`cursor-pointer whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 tabular-nums ${
              activeNav === 'documents'
                ? 'border-accent text-ink'
                : 'border-transparent hover:text-ink'
            }`}
          >
            {docsCount > 0 ? `Docs (${docsCount})` : 'Docs'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('saved')}
            className={`cursor-pointer whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 tabular-nums ${
              activeNav === 'saved'
                ? 'border-accent text-ink'
                : 'border-transparent hover:text-ink'
            }`}
          >
            {savedCount > 0 ? `Saved (${savedCount})` : 'Saved'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('how-it-works')}
            className={`hidden md:inline-block cursor-pointer whitespace-nowrap shrink-0 py-1 transition-colors border-b-2 ${
              activeNav === 'how-it-works'
                ? 'border-accent text-ink'
                : 'border-transparent hover:text-ink'
            }`}
          >
            How it works
          </button>
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          {authReady && (
            userEmail ? (
              <button
                type="button"
                onClick={onSignOut}
                title={`Signed in as ${userEmail}. Click to sign out.`}
                className="hidden sm:inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted transition-colors hover:bg-subtle hover:text-ink whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            ) : (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={onSignIn}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <LogIn className="h-3.5 w-3.5" />
                {isSigningIn ? 'Signing in...' : 'Sign in'}
              </button>
            )
          )}

          <button
            type="button"
            onClick={onNewDraft}
            className="cursor-pointer rounded-md bg-accent px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover whitespace-nowrap shrink-0"
          >
            {hasActiveDraft ? 'New draft' : 'Start fresh'}
          </button>
        </div>
      </div>
    </header>
  );
}

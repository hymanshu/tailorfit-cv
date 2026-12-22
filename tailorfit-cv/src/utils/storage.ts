import type { CompressionMode } from '../shared/tokenReducer';
import {
  isValidCompressedVault,
  type CompressedSourceVault,
} from '../shared/sourceVault';
import {
  DEFAULT_TOKEN_QUOTA,
  type DraftingMode,
  type TailoredDraft,
  type UserDocument,
} from '../types';

const MASTER_RESUME_KEY = 'plaindraft_master_resume_v1';
const SAVED_DRAFTS_KEY = 'plaindraft_saved_drafts_v1';
const SUPPORTING_DOCS_KEY = 'plaindraft_supporting_docs_v1';
const TOKEN_STATE_KEY = 'plaindraft_token_state_v1';
const DRAFTING_MODE_KEY = 'plaindraft_drafting_mode_v1';

export interface LocalTokenState {
  tokenQuota: number;
  tokensUsed: number;
  tokensSaved: number;
  compressionMode: CompressionMode;
}

export function loadMasterResume(): string {
  try {
    return localStorage.getItem(MASTER_RESUME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveMasterResume(text: string): void {
  try {
    localStorage.setItem(MASTER_RESUME_KEY, text);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedDrafts(): TailoredDraft[] {
  try {
    const raw = localStorage.getItem(SAVED_DRAFTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDrafts(drafts: TailoredDraft[]): void {
  try {
    localStorage.setItem(SAVED_DRAFTS_KEY, JSON.stringify(drafts.slice(0, 30)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalDocuments(): UserDocument[] {
  try {
    const raw = localStorage.getItem(SUPPORTING_DOCS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalDocuments(docs: UserDocument[]): void {
  try {
    localStorage.setItem(SUPPORTING_DOCS_KEY, JSON.stringify(docs.slice(0, 30)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalTokenState(): LocalTokenState {
  try {
    const raw = localStorage.getItem(TOKEN_STATE_KEY);
    if (!raw) {
      return {
        tokenQuota: DEFAULT_TOKEN_QUOTA,
        tokensUsed: 0,
        tokensSaved: 0,
        compressionMode: 'safe',
      };
    }
    const parsed = JSON.parse(raw);
    return {
      tokenQuota:
        typeof parsed?.tokenQuota === 'number' && parsed.tokenQuota >= 1000
          ? Math.round(parsed.tokenQuota)
          : DEFAULT_TOKEN_QUOTA,
      tokensUsed:
        typeof parsed?.tokensUsed === 'number' && parsed.tokensUsed >= 0
          ? Math.round(parsed.tokensUsed)
          : 0,
      tokensSaved:
        typeof parsed?.tokensSaved === 'number' && parsed.tokensSaved >= 0
          ? Math.round(parsed.tokensSaved)
          : 0,
      compressionMode:
        parsed?.compressionMode === 'off' || parsed?.compressionMode === 'aggressive'
          ? parsed.compressionMode
          : 'safe',
    };
  } catch {
    return {
      tokenQuota: DEFAULT_TOKEN_QUOTA,
      tokensUsed: 0,
      tokensSaved: 0,
      compressionMode: 'safe',
    };
  }
}

export function saveLocalTokenState(state: LocalTokenState): void {
  try {
    localStorage.setItem(TOKEN_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDraftingMode(): DraftingMode {
  try {
    const raw = localStorage.getItem(DRAFTING_MODE_KEY);
    if (raw === 'hybrid' || raw === 'ai') return raw;
    return 'scripted';
  } catch {
    return 'scripted';
  }
}

export function saveDraftingMode(mode: DraftingMode): void {
  try {
    localStorage.setItem(DRAFTING_MODE_KEY, mode);
  } catch {
    // Ignore storage quota errors
  }
}

const COMPRESSED_VAULT_PREFIX = 'plaindraft_compressed_vault_v1_';

export function loadCompressedVault(scopeKey = 'local'): CompressedSourceVault | null {
  try {
    const raw = localStorage.getItem(`${COMPRESSED_VAULT_PREFIX}${scopeKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isValidCompressedVault(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCompressedVault(
  scopeKey = 'local',
  vault: CompressedSourceVault | null
): void {
  try {
    const key = `${COMPRESSED_VAULT_PREFIX}${scopeKey}`;
    if (!vault) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, JSON.stringify(vault));
    }
  } catch {
    // Ignore storage quota errors
  }
}

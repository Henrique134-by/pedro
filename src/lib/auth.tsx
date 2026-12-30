import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";

type AuthState = {
  session: Session | null;
  user: User | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signUp: (email: string, password: string, name: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | undefined>(undefined);

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (message.includes("Invalid login credentials")) return "E-mail ou senha incorretos.";
  if (message.includes("User already registered")) return "Este e-mail já possui uma conta.";
  if (message.includes("Password should be at least"))
    return "A senha deve ter pelo menos 6 caracteres.";
  if (lower.includes("email not confirmed"))
    return "Confirme seu e-mail pelo link enviado antes de entrar.";
  if (lower.includes("failed to fetch") || lower.includes("network"))
    return "Sem conexão com o servidor. Verifique sua internet e tente novamente.";
  if (lower.includes("jwt expired") || lower.includes("session expired"))
    return "Sua sessão expirou. Entre novamente para continuar.";
  if (message.includes("Unable to validate email") || lower.includes("invalid"))
    return "Informe um e-mail válido.";
  return message;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;

    let active = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setSession(null);
          return;
        }
        const current = data.session;
        if (current?.expires_at && current.expires_at * 1000 < Date.now()) {
          // Tenta renovar automaticamente; se falhar, retorna ao login sem piscar a tela.
          return supabase.auth.refreshSession().then(({ data: refreshed }) => {
            if (!active) return;
            setSession(refreshed.session ?? null);
          });
        }
        setSession(current);
      })
      .catch(() => {
        if (active) setSession(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "SIGNED_OUT") {
        setSession(null);
        return;
      }
      setSession(nextSession);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function signIn(email: string, password: string) {
    if (!isSupabaseConfigured || !supabase) return { error: "Configuração do Supabase ausente." };
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      return { error: error ? translateAuthError(error.message) : null };
    } catch {
      return { error: "Não foi possível conectar ao servidor. Tente novamente." };
    }
  }

  async function signUp(email: string, password: string, name: string) {
    if (!isSupabaseConfigured || !supabase) return { error: "Configuração do Supabase ausente." };
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { name: name.trim() } },
      });
      if (error) return { error: translateAuthError(error.message) };
      if (data.user) {
        await supabase.from("profiles").upsert({ id: data.user.id, name: name.trim() });
      }
      return { error: null };
    } catch {
      return { error: "Não foi possível conectar ao servidor. Tente novamente." };
    }
  }

  async function signOut() {
    if (!supabase) return;
    try {
      await supabase.auth.signOut();
    } finally {
      setSession(null);
    }
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        loading,
        configured: isSupabaseConfigured,
        signIn,
        signUp,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return ctx;
}

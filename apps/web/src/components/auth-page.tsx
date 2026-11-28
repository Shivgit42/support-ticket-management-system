"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { AudioLines, Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { login, registration, type Account } from "@relay/contracts";
import { ApiError, data, json } from "@/lib/api";
import { sessionKey, useSession } from "@/lib/queries";
import { Brand } from "./brand";
import { ErrorMessage, Loading } from "./feedback";
import { Field } from "./field";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

type Credentials = { name?: string; email: string; password: string };

export function AuthPage({
  mode,
  returnTo = "/dashboard",
}: {
  mode: "login" | "register";
  returnTo?: string;
}) {
  const signup = mode === "register";
  const router = useRouter();
  const client = useQueryClient();
  const session = useSession();
  const [visible, setVisible] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Credentials>({ resolver: zodResolver(signup ? registration : login) });

  useEffect(() => {
    if (session.data) router.replace(returnTo);
  }, [router, session.data, returnTo]);

  async function submit(values: Credentials) {
    setFailure(null);
    try {
      const account = await data<Account>(`/auth/${mode}`, json("POST", values));
      await client.cancelQueries();
      client.removeQueries({ queryKey: ["tickets"] });
      client.setQueryData(sessionKey, account);
      router.replace(returnTo);
    } catch (error) {
      if (error instanceof ApiError) {
        for (const issue of error.issues) {
          if (issue.field === "name" || issue.field === "email" || issue.field === "password") {
            setError(issue.field, { message: issue.message });
          }
        }
      }
      setFailure(error);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-main">
        <Link href="/dashboard" className="auth-brand" aria-label="Relay Support home">
          <Brand />
        </Link>
        {session.data ? (
          <Loading label="Opening your workspace…" />
        ) : (
          <div className="auth-form-wrap">
            <h1>{signup ? "Create an account" : "Sign in to Relay"}</h1>
            <p className="muted">
              {signup
                ? "Submit requests and track updates in one place."
                : "Open your workspace to manage support tickets."}
            </p>
            <form className="form-stack" onSubmit={handleSubmit(submit)} noValidate>
              {signup && (
                <Field id="name" label="Full name" error={errors.name?.message}>
                  <Input
                    id="name"
                    autoComplete="name"
                    placeholder="Alex Rivera"
                    aria-invalid={!!errors.name}
                    aria-describedby={errors.name ? "name-help" : undefined}
                    {...register("name")}
                  />
                </Field>
              )}
              <Field id="email" label="Email address" error={errors.email?.message}>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  aria-invalid={!!errors.email}
                  aria-describedby={errors.email ? "email-help" : undefined}
                  {...register("email")}
                />
              </Field>
              <Field
                id="password"
                label="Password"
                hint={signup ? "Use at least 12 characters." : undefined}
                error={errors.password?.message}
              >
                <div className="password-wrap">
                  <Input
                    id="password"
                    type={visible ? "text" : "password"}
                    autoComplete={signup ? "new-password" : "current-password"}
                    aria-invalid={!!errors.password}
                    aria-describedby={errors.password || signup ? "password-help" : undefined}
                    {...register("password")}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setVisible(!visible)}
                    aria-label={visible ? "Hide password" : "Show password"}
                  >
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </Field>
              {failure !== null && <ErrorMessage error={failure} />}
              <Button type="submit" disabled={isSubmitting} className="w-full">
                {isSubmitting ? "Please wait…" : signup ? "Create account" : "Sign in"}
              </Button>
            </form>
            <p className="auth-switch">
              {signup ? "Already have an account?" : "New to Relay?"}{" "}
              <Link href={signup ? "/login" : "/register"}>
                {signup ? "Sign in" : "Create an account"}
              </Link>
            </p>
          </div>
        )}
      </section>
      <aside className="auth-visual" aria-hidden="true">
        <div className="auth-orbit orbit-one" />
        <div className="auth-orbit orbit-two" />
        <div className="auth-orbit orbit-three" />
        <div className="auth-emblem">
          <AudioLines size={104} strokeWidth={1.2} />
        </div>
        <div className="auth-orbit-point point-one" />
        <div className="auth-orbit-point point-two" />
      </aside>
    </main>
  );
}

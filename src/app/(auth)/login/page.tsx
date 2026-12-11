import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "../auth-form";
import { login } from "../actions";
import { CallbackError } from "./callback-error";

export const metadata: Metadata = { title: "Log in · CareerScout Cloud" };

export default function LoginPage() {
  return (
    <>
      {/* Reads ?error= at request time; Suspense keeps the form in the static shell. */}
      <Suspense fallback={null}>
        <CallbackError />
      </Suspense>
      <AuthForm mode="login" action={login} />
    </>
  );
}

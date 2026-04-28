"use client";

import { Suspense, useState, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { auth } from "@/lib/firebase";
import {
  verifyPasswordResetCode,
  confirmPasswordReset,
} from "firebase/auth";

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const oobCode = searchParams.get("oobCode") || "";

  const [email, setEmail] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [status, setStatus] = useState<
    "idle" | "verifying" | "ready" | "submitting" | "success" | "error"
  >("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!oobCode) return;

    setStatus("verifying");

    verifyPasswordResetCode(auth, oobCode)
      .then((resultEmail) => {
        setEmail(resultEmail);
        setStatus("ready");
      })
      .catch((e) => {
        console.error(e);
        setError("Código inválido o expirado.");
        setStatus("error");
      });
  }, [oobCode]);

  const handleSubmit = async () => {
    setError(null);

    if (!newPassword) {
      return setError("Ingresa la nueva contraseña");
    }

    if (newPassword !== confirmPassword) {
      return setError("Las contraseñas no coinciden");
    }

    if (!oobCode) {
      return setError("Código de restablecimiento no encontrado");
    }

    try {
      setStatus("submitting");

      await confirmPasswordReset(auth, oobCode, newPassword);

      setStatus("success");

      setTimeout(() => {
        router.push("/");
      }, 1500);
    } catch (e) {
      console.error(e);
      setError(
        "Error al actualizar la contraseña. Intenta de nuevo."
      );
      setStatus("error");
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-100 p-6">
      <div className="bg-white p-8 rounded-2xl shadow w-full max-w-md">
        <h1 className="text-2xl font-bold mb-4">
          Restablecer contraseña
        </h1>

        {!oobCode && (
          <p className="text-sm text-gray-600">
            No se encontró un código de restablecimiento en la URL.
            Usa el enlace que recibiste por correo.
          </p>
        )}

        {status === "verifying" && (
          <p>Verificando enlace...</p>
        )}

        {status === "error" && error && (
          <p className="text-red-600">{error}</p>
        )}

        {status === "ready" && (
          <div>
            <p className="text-sm text-gray-700 mb-3">
              Restablecer contraseña para:
              <strong> {email}</strong>
            </p>

            <input
              type="password"
              placeholder="Nueva contraseña"
              value={newPassword}
              onChange={(e) =>
                setNewPassword(e.target.value)
              }
              className="w-full border p-3 rounded-lg mb-3"
            />

            <input
              type="password"
              placeholder="Confirmar contraseña"
              value={confirmPassword}
              onChange={(e) =>
                setConfirmPassword(e.target.value)
              }
              className="w-full border p-3 rounded-lg mb-3"
            />

            {error && (
              <p className="text-red-600 mb-2">{error}</p>
            )}

            <div className="flex gap-2">
              <button
                onClick={handleSubmit}
                className="bg-indigo-600 text-white px-4 py-2 rounded-lg flex-1"
              >
                Actualizar contraseña
              </button>
            </div>
          </div>
        )}

        {status === "success" && (
          <p className="text-green-600">
            Contraseña actualizada. Redirigiendo al login...
          </p>
        )}
      </div>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div>Cargando...</div>}>
      <ResetPasswordContent />
    </Suspense>
  );
}
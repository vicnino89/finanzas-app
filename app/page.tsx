"use client";

import {
  collection,
  addDoc,
  getDocs,
  deleteDoc,
  updateDoc,
  doc,
  query,
  where,
} from "firebase/firestore";

import { db, auth } from "@/lib/firebase";
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from "firebase/auth";
import { useMemo, useState, useEffect } from "react";
import { useRef } from "react";
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";
import image from "next/image";

export default function Home() {
  // FILTROS
  const [mes, setMes] = useState("Abril");
  const [quincena, setQuincena] = useState("1");
  const [mostrarGraficas, setMostrarGraficas] = useState(true);

  // AUTENTICACIÓN SIMPLE (contraseña para acceder al dashboard)
  const [authenticated, setAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState<any | null>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showReset, setShowReset] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [newUserName, setNewUserName] = useState("");
  const [newUserPass, setNewUserPass] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserRole, setNewUserRole] = useState("user");
  const [editingUser, setEditingUser] = useState<string | null>(null);
  const [editUserName, setEditUserName] = useState("");
  const [editUserPass, setEditUserPass] = useState("");
  const [editUserEmail, setEditUserEmail] = useState("");
  const [editUserRole, setEditUserRole] = useState("user");
  // Inactividad: cerrar sesión tras 5 minutos (300000 ms)
  const inactivityRef = useRef<number | null>(null);
  const INACTIVITY_MS = 5 * 60 * 1000; // 5 minutos
  const [warningVisible, setWarningVisible] = useState(false);
  const [warningCountdown, setWarningCountdown] = useState(30);
  const warningIntervalRef = useRef<number | null>(null);
  // Funciones para controlar el aviso de cuenta regresiva (visibles globalmente)
  const cancelWarning = () => {
    setWarningVisible(false);
    setWarningCountdown(30);
    if (warningIntervalRef.current) {
      window.clearInterval(warningIntervalRef.current);
      warningIntervalRef.current = null;
    }
  };

  const startWarning = () => {
    setWarningVisible(true);
    setWarningCountdown(30);
    if (warningIntervalRef.current) {
      window.clearInterval(warningIntervalRef.current);
    }
    warningIntervalRef.current = window.setInterval(() => {
      setWarningCountdown((c) => c - 1);
    }, 1000) as unknown as number;
  };

  const continueSession = () => {
    // Usuario decide continuar: cancelar aviso y reiniciar timer
    cancelWarning();
    if (inactivityRef.current) {
      window.clearTimeout(inactivityRef.current);
    }
    inactivityRef.current = window.setTimeout(() => {
      startWarning();
    }, INACTIVITY_MS) as unknown as number;
  };

  const logoutNow = () => {
    cancelWarning();
    handleLogout();
  };
  const [selectedTab, setSelectedTab] = useState("dashboard");
  const DEFAULT_ADMIN_PASS = process.env.NEXT_PUBLIC_DASHBOARD_PASSWORD || "1234";

  // CUENTAS DISPONIBLES
  const [cuentas, setCuentas] = useState({
    bbva: "0",
    hey: "0",
    plata: "0",
    efectivo: "0",
  });
  const [newAccountKey, setNewAccountKey] = useState("");
  const [newAccountValue, setNewAccountValue] = useState("");

  // GASTOS PROGRAMADOS DE LA QUINCENA
  const [gastosPendientes, setGastosPendientes] = useState<any[]>([]);

  // GASTOS FIJOS
  const [gastosFijos, setGastosFijos] = useState<any[]>([]);
  const [nuevoGastoFijo, setNuevoGastoFijo] = useState({
    nombre: "",
    monto: "",
    comentario: "",
    cuenta: "BBVA",
    completado: false,
  });
  const [editandoGastoFijo, setEditandoGastoFijo] = useState<number | null>(null);
  const [datosEdicionGastoFijo, setDatosEdicionGastoFijo] = useState<any>(null);
  const [nuevoGasto, setNuevoGasto] = useState({
    nombre: "",
    monto: "",
    fecha: "",
    comentario: "",
    cuenta: "BBVA",
    completado: false,
  });
       const [editandoGastoPendiente, setEditandoGastoPendiente] = useState<number | null>(null);
       const [datosEdicionGastoPendiente, setDatosEdicionGastoPendiente] = useState<any>(null);

  // Componente pequeño para input de fecha: caja pequeña y clic en cualquier parte abre el selector
  function DateInput({ value, onChange, name }: { value: string; onChange: (e: any) => void; name?: string }) {
    const inputRef = useRef<HTMLInputElement | null>(null);
    const handleWrapperClick = () => {
      if (!inputRef.current) return;
      // Intentar usar showPicker si está disponible (Chrome/Chromium)
      try {
        if (typeof (inputRef.current as any).showPicker === "function") {
          (inputRef.current as any).showPicker();
          return;
        }
      } catch (e) {}
      // Fallback: enfocar y simular click
      inputRef.current.focus();
      inputRef.current.click();
    };

    return (
      <div onClick={handleWrapperClick} className="flex items-center cursor-pointer w-40 border rounded-lg px-3 py-1">
        <input
          ref={inputRef}
          type="date"
          name={name}
          value={value}
          onChange={onChange}
          onClick={(e) => e.stopPropagation()}
          className="bg-transparent border-0 w-full outline-none text-sm"
        />
      </div>
    );
  }

  // --- WebAuthn helpers for biometric on mobile ---
  const isMobileDevice = () => {
    if (typeof navigator === "undefined") return false;
    return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
  };

  const supportsPlatformAuthenticator = async () => {
    try {
      if (typeof (window as any).PublicKeyCredential !== "undefined" && typeof (window as any).PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === "function") {
        return await (window as any).PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      }
      return false;
    } catch (e) {
      return false;
    }
  };

  const bufferToBase64Url = (buffer: ArrayBuffer) => {
    const bytes = new Uint8Array(buffer);
    let str = "";
    for (const b of bytes) str += String.fromCharCode(b);
    return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };

  const base64UrlToBuffer = (base64url: string) => {
    const pad = (4 - (base64url.length % 4)) % 4;
    const base64 = (base64url + "=".repeat(pad)).replace(/-/g, "+").replace(/_/g, "/");
    const str = atob(base64);
    const buf = new Uint8Array(str.length);
    for (let i = 0; i < str.length; i++) buf[i] = str.charCodeAt(i);
    return buf.buffer;
  };

  const randomChallenge = (len = 32) => {
    const arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    return arr.buffer;
  };

  // Ensure biometric credential exists and authenticate the user. Returns true on success.
  // Server-backed registration: request options from server, call navigator.credentials.create(), then verify server-side
  const serverRegisterBiometric = async (username: string) => {
    try {
      const res = await fetch('/api/webauthn/register/options', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username }) });
      if (!res.ok) return false;
      const opts = await res.json();

      // Convert base64url fields to ArrayBuffers where required
      opts.challenge = base64UrlToBuffer(opts.challenge);
      if (opts.user && typeof opts.user.id === 'string') opts.user.id = base64UrlToBuffer(opts.user.id);
      if (opts.excludeCredentials) {
        opts.excludeCredentials = opts.excludeCredentials.map((c: any) => ({ ...c, id: base64UrlToBuffer(c.id) }));
      }

      const cred: any = await navigator.credentials.create({ publicKey: opts } as any);
      if (!cred) return false;

      const attestationResponse = {
        id: cred.id,
        rawId: bufferToBase64Url(cred.rawId instanceof ArrayBuffer ? cred.rawId : new Uint8Array(cred.rawId).buffer),
        type: cred.type,
        response: {
          clientDataJSON: bufferToBase64Url(cred.response.clientDataJSON),
          attestationObject: bufferToBase64Url(cred.response.attestationObject),
        },
      };

      const verifyRes = await fetch('/api/webauthn/register/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, attestationResponse }) });
      const verifyJson = await verifyRes.json();
      return verifyRes.ok && verifyJson.verified;
    } catch (e) {
      console.warn('register biometric error', e);
      return false;
    }
  };

  // Server-backed authentication: get options, call navigator.credentials.get(), then verify server-side
  const serverAuthenticateBiometric = async (username: string) => {
    try {
      const res = await fetch('/api/webauthn/authenticate/options', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username }) });
      if (!res.ok) {
        if (res.status === 404) return 'no-credentials';
        return false;
      }
      const opts = await res.json();

      opts.challenge = base64UrlToBuffer(opts.challenge);
      if (opts.allowCredentials) {
        opts.allowCredentials = opts.allowCredentials.map((c: any) => ({ ...c, id: base64UrlToBuffer(c.id) }));
      }

      const assertion: any = await navigator.credentials.get({ publicKey: opts } as any);
      if (!assertion) return false;

      const assertionResponse = {
        id: assertion.id,
        rawId: bufferToBase64Url(assertion.rawId instanceof ArrayBuffer ? assertion.rawId : new Uint8Array(assertion.rawId).buffer),
        type: assertion.type,
        response: {
          authenticatorData: bufferToBase64Url(assertion.response.authenticatorData),
          clientDataJSON: bufferToBase64Url(assertion.response.clientDataJSON),
          signature: bufferToBase64Url(assertion.response.signature),
          userHandle: assertion.response.userHandle ? bufferToBase64Url(assertion.response.userHandle) : null,
        },
      };

      const verifyRes = await fetch('/api/webauthn/authenticate/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, assertionResponse }) });
      if (verifyRes.status === 404) return 'no-credentials';
      const verifyJson = await verifyRes.json();
      return verifyRes.ok && verifyJson.verified;
    } catch (e) {
      console.warn('authenticate biometric error', e);
      return false;
    }
  };


 
      // AMEX removido: mantenemos solo gastos fijos/pendientes e ingresos

   // INGRESOS
   const [ingresos, setIngresos] = useState<any[]>([]);
   const [nuevoIngreso, setNuevoIngreso] = useState({
    nombre: "",
    monto: "",
   });
   const [editandoIngreso, setEditandoIngreso] = useState<number | null>(null);
   const [datosEdicionIngreso, setDatosEdicionIngreso] = useState<any>(null);

   // GENERAR CLAVE PARA LOCALSTORAGE POR MES Y QUINCENA
   const generarClaveDatos = (mesValor: string, quincenaValor: string) => {
    const userPart = currentUser?.username || "public";
    return `reporteFinanzas_${userPart}_${mesValor}_${quincenaValor}`;
   };

   // CARGAR DATOS AL CAMBIAR MES O QUINCENA
   useEffect(() => {
    const clave = generarClaveDatos(mes, quincena);
    const datosGuardados = localStorage.getItem(clave);
    
    if (datosGuardados) {
      try {
        const datos = JSON.parse(datosGuardados);
        setCuentas(datos.cuentas || {
          bbva: "0",
          hey: "0",
          plata: "0",
          efectivo: "0",
        });
        setIngresos(datos.ingresos || []);
        setGastosFijos(datos.gastosFijos || []);
        setGastosPendientes(datos.gastosPendientes || []);
        // gastosAmex eliminado
      } catch (error) {
        console.error("Error al cargar datos:", error);
      }
    } else {
      // Si no hay datos guardados, limpiar todo
      setCuentas({
        bbva: "0",
        hey: "0",
        plata: "0",
        efectivo: "0",
      });
      setIngresos([]);
      setGastosFijos([]);
      setGastosPendientes([]);
    }
  }, [mes, quincena, currentUser]);

  // Verificar si ya está autenticado en esta sesión
  useEffect(() => {
    try {
      const storedUsers = localStorage.getItem("finanzas_users");
      if (storedUsers) {
        const parsed = JSON.parse(storedUsers);
        setUsers(parsed);
        // Intento de migración automática: crear en Firebase Auth usuarios con contraseña en texto plano
        (async () => {
          for (const u of parsed) {
            try {
              if (!u.migrated && u.password && !isHashed(u.password)) {
                const email = `${u.username}@finanzas.local`;
                await createUserWithEmailAndPassword(auth, email, u.password);
                u.migrated = true;
              }
            } catch (e) {
              // ya existe o error, ignora
            }
          }
          try { localStorage.setItem("finanzas_users", JSON.stringify(parsed)); } catch (e) {}
        })();
      } else {
        (async () => {
          const hashed = await hashPassword(DEFAULT_ADMIN_PASS);
          const defaultAdmin = [{ username: "admin", password: hashed, role: "admin", migrated: false }];
          localStorage.setItem("finanzas_users", JSON.stringify(defaultAdmin));
          setUsers(defaultAdmin);
          // intentar crear admin en Auth con la contraseña por defecto (si NO está hasheada)
          try {
            const email = `admin@finanzas.local`;
            await createUserWithEmailAndPassword(auth, email, DEFAULT_ADMIN_PASS);
            const updated = [{ username: "admin", password: hashed, role: "admin", migrated: true }];
            localStorage.setItem("finanzas_users", JSON.stringify(updated));
            setUsers(updated);
          } catch (e) {
            // ignore
          }
        })();
      }

      const cu = sessionStorage.getItem("finanzas_currentUser");
      if (cu) {
        const parsed = JSON.parse(cu);
        setCurrentUser(parsed);
        setAuthenticated(true);
      }
    } catch (e) {
      console.warn("No se pudo leer sessionStorage/localStorage", e);
    }
  }, []);


  
   // AUTO-GUARDAR DATOS CUANDO CAMBIAN
   /* useEffect(() => {
    const clave = generarClaveDatos(mes, quincena);
    const datos = {
      mes,
      quincena,
      cuentas,
      ingresos,
      gastosFijos,
      gastosPendientes,
      gastosAmex,
      fechaGuardado: new Date().toLocaleString(),
    };
    
    localStorage.setItem(clave, JSON.stringify(datos));
   }, [mes, quincena, cuentas, ingresos, gastosFijos, gastosPendientes, gastosAmex]); */

  useEffect(() => {
  cargarIngresos();
  cargarGastosFijos();
  cargarGastosPendientes();
  cargarCuentasFirebase();
  }, []);

  // Gestionar inactividad: si el usuario está autenticado, reiniciar timer en actividad
  useEffect(() => {
    if (!authenticated) {
      // asegurar limpiar si no autenticado
      if (inactivityRef.current) {
        window.clearTimeout(inactivityRef.current);
        inactivityRef.current = null;
      }
      return;
    }

    

    const resetTimer = () => {
      // actividad: cancelar posible warning y reiniciar timer
      cancelWarning();
      if (inactivityRef.current) {
        window.clearTimeout(inactivityRef.current);
      }
      inactivityRef.current = window.setTimeout(() => {
        // en lugar de cerrar directamente, mostrar aviso con cuenta regresiva
        startWarning();
      }, INACTIVITY_MS) as unknown as number;
    };

    // eventos que consideramos como actividad
    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'click', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer));

    // iniciar timer la primera vez
    resetTimer();

    return () => {
      if (inactivityRef.current) {
        window.clearTimeout(inactivityRef.current);
        inactivityRef.current = null;
      }
      if (warningIntervalRef.current) {
        window.clearInterval(warningIntervalRef.current);
        warningIntervalRef.current = null;
      }
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [authenticated]);

  // manejar el countdown: si llega a 0, cerrar sesión
  useEffect(() => {
    if (warningVisible && warningCountdown <= 0) {
      cancelWarning();
      handleLogout();
    }
  }, [warningVisible, warningCountdown]);

   const actualizarCuenta = (campo: string, valor: string) => {
     setCuentas((prev) => ({
       ...prev,
       [campo]: valor,
      }));
    };

  const addAccount = () => {
    const raw = (newAccountKey || '').trim();
    if (!raw) return alert('Nombre de cuenta requerido');
    // normalizar key: quitar espacios y pasar a minusculas
    const key = raw.replace(/\s+/g, '_').toLowerCase();
    if ((cuentas as any)[key] !== undefined) return alert('La cuenta ya existe');
    const value = newAccountValue ? String(newAccountValue) : '0';
    setCuentas((prev) => ({ ...prev, [key]: value }));
    setNewAccountKey('');
    setNewAccountValue('');
  };

  const removeAccount = (key: string) => {
    if (!confirm(`¿Eliminar la cuenta ${key}? Esta acción no afecta a registros históricos.`)) return;
    const copy: any = { ...cuentas };
    delete copy[key];
    setCuentas(copy);
  };
  const canModify = () => currentUser && currentUser.role !== "viewer";
  const isAdmin = () => currentUser && currentUser.role === "admin";
   const guardarCuentasFirebase = async () => {
  if (!canModify()) return alert("No tienes permisos para guardar cuentas");
    await addDoc(collection(db, "cuentas"), {
     ...cuentas,
     mes,
     quincena,
     username: currentUser?.username || null,
     updatedAt: new Date(),
    });

   alert("Cuentas guardadas en Firebase");
  };

  const cargarCuentasFirebase = async () => {
  const col = collection(db, "cuentas");
  const q = currentUser ? query(col, where("username", "==", currentUser.username)) : col;
  const querySnapshot = await getDocs(q as any);

  let ultimaCuenta = null;

  querySnapshot.forEach((documento) => {
    ultimaCuenta = documento.data();
  });

  if (ultimaCuenta) {
    setCuentas({
      bbva: String((ultimaCuenta as any).bbva || "0"),
      hey: String((ultimaCuenta as any).hey || "0"),
      plata: String((ultimaCuenta as any).plata || "0"),
      efectivo: String((ultimaCuenta as any).efectivo || "0"),
    });
  }
};

  // FUNCIÓN PARA OBTENER EL DÍA DE LA SEMANA
  const obtenerFechaConDia = (fecha: string) => {
    if (!fecha) return "";
    
    const diasSemana = [
      "Domingo",
      "Lunes",
      "Martes",
      "Miércoles",
      "Jueves",
      "Viernes",
      "Sábado",
    ];
    
    const date = new Date(fecha + "T00:00:00");
    const diaSemana = diasSemana[date.getDay()];
    
    return `${fecha} ${diaSemana}`;
  };

const cargarIngresos = async () => {
  const col = collection(db, "ingresos");

  const q = query(
    col,
    where("username", "==", currentUser?.username || null),
    where("mes", "==", mes),
    where("quincena", "==", quincena)
  );

  const querySnapshot = await getDocs(q);

  const lista: any[] = [];

  querySnapshot.forEach((documento) => {
    lista.push({
      id: documento.id,
      ...(documento.data() as any),
    });
  });

  lista.sort((a, b) =>
    new Date(a.fecha || a.createdAt || 0).getTime() -
    new Date(b.fecha || b.createdAt || 0).getTime()
  );

  setIngresos(lista);
};

  const handleLogin = async () => {
    // Primero intenta Firebase Auth (usuarios migrados)
    const email = `${loginUsername}@finanzas.local`;
    try {
      await signInWithEmailAndPassword(auth, email, loginPassword);
      // Si pasó, buscamos el role en users locales
      const user = users.find((u: any) => u.username === loginUsername) || { username: loginUsername, role: "user" };
      // Si es móvil y el dispositivo soporta autenticador de plataforma, requerir biometría server-side
      if (isMobileDevice() && await supportsPlatformAuthenticator()) {
        const authRes = await serverAuthenticateBiometric(user.username || loginUsername);
        if (authRes === 'no-credentials') {
          if (confirm('No hay credenciales biométricas registradas para este usuario en este dispositivo. ¿Deseas registrarlas ahora?')) {
            const regOk = await serverRegisterBiometric(user.username || loginUsername);
            if (!regOk) {
              addLog({ action: "login_biometric_failed", username: loginUsername, success: false, ts: new Date().toISOString() });
              alert('Registro biométrico fallido. Acceso denegado.');
              return;
            }
          } else {
            return alert('Acceso denegado sin registro biométrico.');
          }
        } else if (!authRes) {
          addLog({ action: "login_biometric_failed", username: loginUsername, success: false, ts: new Date().toISOString() });
          alert("Autenticación biométrica fallida o cancelada. Acceso denegado.");
          return;
        }
      }

      setCurrentUser(user);
      setAuthenticated(true);
      try { sessionStorage.setItem("finanzas_currentUser", JSON.stringify(user)); } catch (e) {}
      if (user && user.role !== "admin") setSelectedTab("dashboard");
      addLog({ action: "login", username: loginUsername, success: true, ts: new Date().toISOString() });
      return;
    } catch (e) {
      // Fall back a sistema local
    }

    const hashedInput = await hashPassword(loginPassword);
    const user = users.find((u: any) => {
      if (u.username !== loginUsername) return false;
      if (isHashed(u.password)) return u.password === hashedInput;
      return u.password === loginPassword;
    });
    const success = Boolean(user);
    addLog({ action: "login", username: loginUsername, success, ts: new Date().toISOString() });
    if (success) {
      // Si es móvil, requerir biometría antes de establecer la sesión (server-side)
      if (isMobileDevice() && await supportsPlatformAuthenticator()) {
        const authRes2 = await serverAuthenticateBiometric(user.username || loginUsername);
        if (authRes2 === 'no-credentials') {
          if (confirm('No hay credenciales biométricas registradas para este usuario en este dispositivo. ¿Deseas registrarlas ahora?')) {
            const regOk2 = await serverRegisterBiometric(user.username || loginUsername);
            if (!regOk2) {
              addLog({ action: "login_biometric_failed", username: loginUsername, success: false, ts: new Date().toISOString() });
              return alert('Registro biométrico fallido. Acceso denegado.');
            }
          } else {
            return alert('Acceso denegado sin registro biométrico.');
          }
        } else if (!authRes2) {
          addLog({ action: "login_biometric_failed", username: loginUsername, success: false, ts: new Date().toISOString() });
          return alert("Autenticación biométrica fallida o cancelada. Acceso denegado.");
        }
      }

      setCurrentUser(user);
      setAuthenticated(true);
      try {
        sessionStorage.setItem("finanzas_currentUser", JSON.stringify(user));
      } catch (e) {}
      if (user && user.role !== "admin") setSelectedTab("dashboard");

      // Si era usuario local con contraseña en texto plano, intentar crear en Firebase Auth y marcar migrado
      try {
        if (user && user.password && !isHashed(user.password)) {
          const email2 = `${user.username}@finanzas.local`;
          await createUserWithEmailAndPassword(auth, email2, user.password);
          const updated = users.map((u: any) => u.username === user.username ? { ...u, migrated: true } : u);
          saveUsers(updated);
        }
      } catch (e) {}
    } else {
      alert("Credenciales incorrectas");
    }
  };

  const handleLogout = () => {
    setAuthenticated(false);
    setCurrentUser(null);
    try {
      sessionStorage.removeItem("finanzas_currentUser");
    } catch (e) {}
    try {
      signOut(auth);
    } catch (e) {}
  };

  const saveUsers = (arr: any[]) => {
    setUsers(arr);
    try {
      localStorage.setItem("finanzas_users", JSON.stringify(arr));
    } catch (e) {}
  };

  // Llama a la API server-side para actualizar usuario en Firebase Auth (requiere configurar credenciales en el servidor)
  const updateUserOnServer = async (oldUsername: string, newUsername: string, newPassword?: string | null, role?: string) => {
    try {
      const res = await fetch('/api/admin/update-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldUsername, newUsername, newPassword, role })
      });
      return res.ok;
    } catch (e) {
      return false;
    }
  };

  const addLog = (entry: any) => {
    try {
      const existing = JSON.parse(localStorage.getItem("finanzas_logs") || "[]");
      existing.push(entry);
      localStorage.setItem("finanzas_logs", JSON.stringify(existing));
    } catch (e) {
      console.warn("No se pudo guardar log", e);
    }
  };

  const isHashed = (pw: string) => {
    return typeof pw === "string" && /^[0-9a-f]{64}$/i.test(pw);
  };

  const hashPassword = async (pw: string) => {
    try {
      const enc = new TextEncoder();
      const data = await crypto.subtle.digest("SHA-256", enc.encode(pw));
      return Array.from(new Uint8Array(data)).map((b) => b.toString(16).padStart(2, "0")).join("");
    } catch (e) {
      return pw;
    }
  };

  const addUser = async (
    username: string,
    password: string,
    role: string,
    email?: string
  ) => {
    if (!currentUser || currentUser.role !== "admin") {
      alert("No tienes permisos para crear usuarios");
      return;
    }

    if (!username || !password) {
      return alert("Usuario y contraseña son requeridos");
    }

    if (users.find((u: any) => u.username === username)) {
      return alert("El usuario ya existe");
    }

    const hashed = await hashPassword(password);

    const emailToUse = email || `${username}@finanzas.local`;

    const newUsers = [
      ...users,
      {
        username,
        email: emailToUse,
        password: hashed,
        role,
        migrated: false,
      },
    ];

    saveUsers(newUsers);

    addLog({
      action: "create_user",
      by: currentUser.username,
      username,
      role,
      ts: new Date().toISOString(),
    });

    try {
      if (!isHashed(password)) {
        await createUserWithEmailAndPassword(
          auth,
          emailToUse,
          password
        );

        const updated = newUsers.map((u) =>
          u.username === username
            ? { ...u, migrated: true }
            : u
        );

        saveUsers(updated);
      }
    } catch (e) {
      console.warn("Error creando usuario en Firebase Auth:", e);
    }
};

  const deleteUser = (username: string) => {
    if (!currentUser || currentUser.role !== "admin") {
      alert("No tienes permisos para eliminar usuarios");
      return;
    }
    if (username === currentUser.username) return alert("No puedes eliminarte a ti mismo");
    const adminsLeft = users.filter((u: any) => u.role === "admin" && u.username !== username);
    if (users.find((u: any) => u.username === username && u.role === "admin") && adminsLeft.length === 0) {
      return alert("Debe quedar al menos un admin");
    }
    const newUsers = users.filter((u: any) => u.username !== username);
    saveUsers(newUsers);
    addLog({ action: "delete_user", by: currentUser.username, username, ts: new Date().toISOString() });
  };

 const agregarIngreso = async () => {
  if (!canModify()) return alert("No tienes permisos para agregar ingresos");
  if (!nuevoIngreso.nombre || !nuevoIngreso.monto) return;

  await addDoc(collection(db, "ingresos"), {
    nombre: nuevoIngreso.nombre,
    monto: Number(nuevoIngreso.monto),
    mes,
    quincena,
    fecha: new Date(),
    username: currentUser?.username || null,
  });

  setNuevoIngreso({
    nombre: "",
    monto: "",
  });

  cargarIngresos();
};

  // FUNCIONES DE EDICIÓN Y ELIMINACIÓN PARA INGRESOS
  const iniciarEdicionIngreso = (ingreso: any) => {
    setEditandoIngreso(ingreso.id);
    setDatosEdicionIngreso({ ...ingreso });
  };

  const guardarEdicionIngreso = () => {
    if (!datosEdicionIngreso.nombre || !datosEdicionIngreso.monto) return;
    
    setIngresos((prev) =>
      prev.map((item) =>
        item.id === editandoIngreso
          ? { ...datosEdicionIngreso, monto: Number(datosEdicionIngreso.monto) }
          : item
      )
    );
    
    setEditandoIngreso(null);
    setDatosEdicionIngreso(null);
  };

  const cancelarEdicionIngreso = () => {
    setEditandoIngreso(null);
    setDatosEdicionIngreso(null);
  };

  const eliminarIngreso = async (id: string) => {
    if (!canModify()) return alert("No tienes permisos para eliminar ingresos");
    if (!id) return;
    await deleteDoc(doc(db, "ingresos", String(id)));
    cargarIngresos();
  };

  /* const agregarGastoFijo = () => {
    if (!nuevoGastoFijo.nombre || !nuevoGastoFijo.monto) return;

    setGastosFijos([
      ...gastosFijos,
      {
        id: Date.now(),
        ...nuevoGastoFijo,
        monto: Number(nuevoGastoFijo.monto),
      },
    ]);

    setNuevoGastoFijo({
      nombre: "",
      monto: "",
      comentario: "",
      cuenta: "BBVA",
      completado: false,
    });
  }; */
  
 const cargarGastosFijos = async () => {
  const col = collection(db, "gastosFijos");

  const q = query(
    col,
    where("username", "==", currentUser?.username || null),
    where("mes", "==", mes),
    where("quincena", "==", quincena)
  );

  const querySnapshot = await getDocs(q);

  const lista: any[] = [];

  querySnapshot.forEach((documento) => {
    lista.push({
      id: documento.id,
      ...(documento.data() as any),
    });
  });

  lista.sort((a, b) =>
    new Date(a.fecha || a.createdAt || 0).getTime() -
    new Date(b.fecha || b.createdAt || 0).getTime()
  );

  setGastosFijos(lista);
 };

const agregarGastoFijo = async () => {
  if (!canModify()) return alert("No tienes permisos para agregar gastos");
  if (!nuevoGastoFijo.nombre || !nuevoGastoFijo.monto) return;

  await addDoc(collection(db, "gastosFijos"), {
    nombre: nuevoGastoFijo.nombre,
    monto: Number(nuevoGastoFijo.monto),
    comentario: nuevoGastoFijo.comentario,
    cuenta: nuevoGastoFijo.cuenta,
    completado: false,
    mes,
    quincena,
    fecha: new Date(),
    username: currentUser?.username || null,
  });

  setNuevoGastoFijo({
    nombre: "",
    monto: "",
    comentario: "",
    cuenta: "BBVA",
    completado: false,
  });

  cargarGastosFijos();
};

// AMEX removido: no hay carga/alta/elim de gastosAmex

  /* const agregarGastoPendiente = () => {
    if (!nuevoGasto.nombre || !nuevoGasto.monto) return;

    setGastosPendientes([
      ...gastosPendientes,
      {
        id: Date.now(),
        ...nuevoGasto,
        monto: Number(nuevoGasto.monto),
      },
    ]);

    setNuevoGasto({
      nombre: "",
      monto: "",
      fecha: "",
      comentario: "",
      cuenta: "BBVA",
      completado: false,
    });
  }; */

 const cargarGastosPendientes = async () => {
  const col = collection(db, "gastosPendientes");

  const q = query(
    col,
    where("username", "==", currentUser?.username || null),
    where("mes", "==", mes),
    where("quincena", "==", quincena)
  );

  const querySnapshot = await getDocs(q);

  const lista: any[] = [];

  querySnapshot.forEach((documento) => {
    lista.push({
      id: documento.id,
      ...(documento.data() as any),
    });
  });

  lista.sort((a, b) =>
    new Date(a.fecha || a.createdAt || 0).getTime() -
    new Date(b.fecha || b.createdAt || 0).getTime()
  );

  setGastosPendientes(lista);
 };

 const agregarGastoPendiente = async () => {
  if (!canModify()) return alert("No tienes permisos para agregar gastos");
  if (!nuevoGasto.nombre || !nuevoGasto.monto) return;

   await addDoc(collection(db, "gastosPendientes"), {
    nombre: nuevoGasto.nombre,
    monto: Number(nuevoGasto.monto),
    fecha: nuevoGasto.fecha,
    comentario: nuevoGasto.comentario,
    cuenta: nuevoGasto.cuenta,
    completado: false,
    mes,
    quincena,
    createdAt: new Date(),
    username: currentUser?.username || null,
    });

   setNuevoGasto({
    nombre: "",
    monto: "",
    fecha: "",
    comentario: "",
    cuenta: "BBVA",
    completado: false,
   });

   cargarGastosPendientes();
 };

  const toggleCompletadoFijo = (id: number) => {
    setGastosFijos((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, completado: !item.completado }
          : item
      )
    );
  };

  const toggleCompletado = (id: number) => {
    setGastosPendientes((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, completado: !item.completado }
          : item
      )
    );
  };

  // FUNCIONES DE EDICIÓN Y ELIMINACIÓN PARA GASTOS FIJOS
  const iniciarEdicionGastoFijo = (gasto: any) => {
    setEditandoGastoFijo(gasto.id);
    setDatosEdicionGastoFijo({ ...gasto });
  };

  const guardarEdicionGastoFijo = () => {
    if (!datosEdicionGastoFijo.nombre || !datosEdicionGastoFijo.monto) return;
    
    setGastosFijos((prev) =>
      prev.map((item) =>
        item.id === editandoGastoFijo
          ? { ...datosEdicionGastoFijo, monto: Number(datosEdicionGastoFijo.monto) }
          : item
      )
    );
    
    setEditandoGastoFijo(null);
    setDatosEdicionGastoFijo(null);
  };

  const cancelarEdicionGastoFijo = () => {
    setEditandoGastoFijo(null);
    setDatosEdicionGastoFijo(null);
  };

  const eliminarGastoFijo = async (id: string) => {
    if (!canModify()) return alert("No tienes permisos para eliminar gastos");
    if (!id) return;
    await deleteDoc(doc(db, "gastosFijos", String(id)));
    cargarGastosFijos();
  };

  // FUNCIONES DE EDICIÓN Y ELIMINACIÓN PARA GASTOS PENDIENTES
  const iniciarEdicionGastoPendiente = (gasto: any) => {
    setEditandoGastoPendiente(gasto.id);
    setDatosEdicionGastoPendiente({ ...gasto });
  };

  const guardarEdicionGastoPendiente = () => {
    if (!datosEdicionGastoPendiente.nombre || !datosEdicionGastoPendiente.monto) return;
    
    setGastosPendientes((prev) =>
      prev.map((item) =>
        item.id === editandoGastoPendiente
          ? { ...datosEdicionGastoPendiente, monto: Number(datosEdicionGastoPendiente.monto) }
          : item
      )
    );
    
    setEditandoGastoPendiente(null);
    setDatosEdicionGastoPendiente(null);
  };

  const cancelarEdicionGastoPendiente = () => {
    setEditandoGastoPendiente(null);
    setDatosEdicionGastoPendiente(null);
  };

  const eliminarGastoPendiente = async (id: string) => {
    if (!canModify()) return alert("No tienes permisos para eliminar gastos");
    if (!id) return;
    await deleteDoc(doc(db, "gastosPendientes", String(id)));
    cargarGastosPendientes();
  };

  // eliminarGastoAmex removido (AMEX eliminado)

  const totalCuentas = useMemo(() => {
    return Object.values(cuentas).reduce(
      (acc, val) => acc + Number(val || 0),
      0
    );
  }, [cuentas]);

  const totalIngresos = useMemo(() => {
    return ingresos.reduce((acc, item) => acc + Number(item.monto), 0);
  }, [ingresos]);

  const totalFijosPendientes = useMemo(() => {
    return gastosFijos
      .filter((g) => !g.completado)
      .reduce((acc, item) => acc + Number(item.monto), 0);
  }, [gastosFijos]);

  const totalAmexFijos = useMemo(() => {
    return gastosFijos
      .filter((g) => String(g.cuenta).toUpperCase() === "AMEX")
      .reduce((acc, item) => acc + Number(item.monto || 0), 0);
  }, [gastosFijos]);

  // AHORROS: gastos fijos cuyo nombre contiene 'ahorro' (insensible a mayúsculas)
  const ahorros = useMemo(() => {
    return gastosFijos.filter((g) => /ahorro/i.test(String(g.nombre || "")));
  }, [gastosFijos]);

  const totalAhorros = useMemo(() => {
    return ahorros.reduce((acc, item) => acc + Number(item.monto || 0), 0);
  }, [ahorros]);

  // Filtrado en Ahorros: texto libre y select de conceptos únicos
  const [filtroAhorroTexto, setFiltroAhorroTexto] = useState("");
  const [filtroAhorroSelect, setFiltroAhorroSelect] = useState("");

  const conceptosAhorro = useMemo(() => {
    const setN = new Set<string>();
    ahorros.forEach((a: any) => { if (a.nombre) setN.add(String(a.nombre)); });
    return Array.from(setN);
  }, [ahorros]);

  const ahorrosFiltrados = useMemo(() => {
    if (filtroAhorroSelect) {
      return ahorros.filter((a) => String(a.nombre) === filtroAhorroSelect);
    }
    if (filtroAhorroTexto) {
      const txt = filtroAhorroTexto.toLowerCase();
      return ahorros.filter((a) => String(a.nombre || "").toLowerCase().includes(txt));
    }
    return ahorros;
  }, [ahorros, filtroAhorroSelect, filtroAhorroTexto]);

  const totalAhorrosFiltrados = useMemo(() => {
    return ahorrosFiltrados.reduce((acc, item) => acc + Number(item.monto || 0), 0);
  }, [ahorrosFiltrados]);

  const totalPendiente = useMemo(() => {
    return gastosPendientes
      .filter((g) => !g.completado)
      .reduce((acc, item) => acc + Number(item.monto), 0);
  }, [gastosPendientes]);

  const totalGastos = totalFijosPendientes + totalPendiente;

  const totalDisponible = totalIngresos - totalGastos;

  const dineroLibreActual = totalCuentas - totalGastos;

  // DATOS PARA GRÁFICAS POR MES
  const datosGraficasMeses = useMemo(() => {
    const monthNames = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

    // Generar datos para los 12 meses: si no hay registros para un mes, los valores serán 0
    return monthNames.map((nomMes) => {
      const ingresosMes = ingresos
        .filter((it: any) => it?.mes === nomMes)
        .reduce((acc: number, it: any) => acc + Number(it?.monto || 0), 0);

      const gastosFijosMes = gastosFijos
        .filter((it: any) => it?.mes === nomMes)
        .reduce((acc: number, it: any) => acc + Number(it?.monto || 0), 0);

      const gastosPendientesMes = gastosPendientes
        .filter((it: any) => it?.mes === nomMes)
        .reduce((acc: number, it: any) => acc + Number(it?.monto || 0), 0);

      const gastosMes = gastosFijosMes + gastosPendientesMes;
      const disponible = ingresosMes - gastosMes;

      return {
        nombre: nomMes,
        gastos: gastosMes,
        ingresos: ingresosMes,
        disponible,
      };
    });
  }, [ingresos, gastosFijos, gastosPendientes]);

  const guardarReporte = () => {
    const clave = generarClaveDatos(mes, quincena);

    const reporte: any = {
      cuentas,
      ingresos,
      gastosFijos,
      ahorros,
      gastosPendientes,
      totals: {
        totalCuentas,
        totalIngresos,
        totalGastos,
        totalDisponible,
        dineroLibreActual,
      },
      hora: new Date().toLocaleTimeString(),
      meses: datosGraficasMeses,
    };

    localStorage.setItem(clave, JSON.stringify(reporte));
    alert(`✓ Reporte ${mes} - Quincena ${quincena} guardado exitosamente`);
  };

  const exportarPDF = () => {
    // Mostrar solo el contenido a imprimir
    const printWindow = window.open("", "", "height=600,width=900");
    const element = document.getElementById("contenido-reporte");
    
    if (!element || !printWindow) return;

    const content = element.innerHTML;
    
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Reporte Finanzas - ${mes} ${quincena === "1" ? "1Q" : "2Q"}</title>
          <style>
            body {
              font-family: Arial, sans-serif;
              padding: 20px;
              background: white;
            }
            * {
              box-sizing: border-box;
            }
            button, select { display: none !important; }
            .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; }
            .md\\:grid-cols-5 { grid-template-columns: repeat(5, 1fr); }
            .md\\:grid-cols-3 { grid-template-columns: repeat(3, 1fr); }
            .md\\:grid-cols-2 { grid-template-columns: repeat(2, 1fr); }
            .bg-white { background: white; }
            .bg-gray-100 { background: #f3f4f6; }
            .bg-green-100 { background: #dcfce7; }
            .bg-red-100 { background: #fee2e2; }
            .bg-blue-100 { background: #dbeafe; }
            .bg-yellow-50 { background: #747158; }
            .rounded-2xl { border-radius: 1rem; }
            .rounded-lg { border-radius: 0.5rem; }
            .shadow { box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
            .p-6 { padding: 1.5rem; }
            .p-4 { padding: 1rem; }
            .p-3 { padding: 0.75rem; }
            .p-2 { padding: 0.5rem; }
            .mb-6 { margin-bottom: 1.5rem; }
            .mt-6 { margin-top: 1.5rem; }
            .mt-4 { margin-top: 1rem; }
            .gap-4 { gap: 1rem; }
            .space-y-4 > * + * { margin-top: 1rem; }
            .border { border: 1px solid #ccc; }
            .text-4xl { font-size: 2.25rem; }
            .text-2xl { font-size: 1.5rem; }
            .font-bold { font-weight: bold; }
            .font-semibold { font-weight: 600; }
            .text-sm { font-size: 0.875rem; }
            .text-center { text-align: center; }
            h1 { margin: 0 0 1rem 0; }
            h2 { margin: 0 0 1rem 0; }
            p { margin: 0.25rem 0; }
          </style>
        </head>
        <body>
          ${content}
        </body>
      </html>
    `);
    
    printWindow.document.close();
    setTimeout(() => {
      printWindow.print();
    }, 250);
  };

  if (!authenticated) {
    return (
      <main className="min-h-screen flex items-center justify-center bg-gray-100 p-6">
        <div className="bg-white p-8 rounded-2xl shadow w-full max-w-md">
        <div className="flex justify-center mb-6">
          <img
            src="/logo_1.png"
            alt="Logo"
            width={180}
            height={180}
            className="object-contain"
          />
        </div>          
          <h1 className="text-2xl font-bold mb-4">Login</h1>
          <input
            placeholder="Usuario"
            value={loginUsername}
            onChange={(e) => setLoginUsername(e.target.value)}
            className="w-full border p-3 rounded-lg mb-3"
          />
          <input
            type="password"
            placeholder="Contraseña"
            value={loginPassword}
            onChange={(e) => setLoginPassword(e.target.value)}
            className="w-full border p-3 rounded-lg mb-4"
          />
          <div className="flex gap-2">
            <button
              onClick={handleLogin}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg flex-1"
            >
              Entrar
            </button>
          </div>
          <div className="mt-3 text-sm">
            <button onClick={() => setShowReset(true)} className="text-indigo-600 underline">¿Olvidaste tu contraseña?</button>
          </div>
          {showReset && (
            <div className="mt-4 border rounded-lg p-4 bg-white">
              <p className="font-semibold mb-2">Restablecer contraseña</p>
              <input placeholder="Correo electrónico" value={resetEmail} onChange={(e) => setResetEmail(e.target.value)} className="w-full border p-2 rounded-lg mb-2" />
              <div className="flex gap-2">
                <button className="bg-indigo-600 text-white px-3 py-2 rounded-lg" onClick={async () => {
                  const emailToUse = resetEmail || (users.find((u:any)=>u.username===loginUsername)?.email);
                  if (!emailToUse) return alert('Introduce un correo válido o el nombre de usuario asociado');
                  try {
                    await sendPasswordResetEmail(auth, emailToUse);
                    alert('Correo de restablecimiento enviado. Revisa tu bandeja.');
                    setShowReset(false);
                  } catch (e) {
                    console.error(e);
                    alert('Error al enviar el correo de restablecimiento');
                  }
                }}>Enviar email</button>
                <button onClick={() => { setShowReset(false); setResetEmail(''); }} className="bg-gray-300 px-3 py-2 rounded-lg">Cancelar</button>
              </div>
            </div>
          )}
          <p className="text-xs text-gray-500 mt-4">Usuario por defecto: <strong>admin</strong>. Cambia la contraseña desde la pestaña de usuarios.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gray-100 p-6 space-y-8">
      {warningVisible && (
        <div className="fixed inset-0 flex items-center justify-center z-50">
          <div className="absolute inset-0 bg-black opacity-50"></div>
          <div className="bg-white p-6 rounded-2xl z-60 max-w-md w-full text-center">
            <h3 className="text-lg font-bold mb-2">Inactividad detectada</h3>
            <p>Por seguridad, la sesión se cerrará en <strong>{warningCountdown}</strong> segundos.</p>
            <div className="flex gap-2 mt-4 justify-center">
              <button onClick={continueSession} className="bg-green-600 text-white px-4 py-2 rounded-lg">Continuar sesión</button>
              <button onClick={logoutNow} className="bg-red-600 text-white px-4 py-2 rounded-lg">Cerrar ahora</button>
            </div>
          </div>
        </div>
      )}
      <div className="flex flex-col md:flex-row items-center md:items-start justify-between gap-4 text-center md:text-left">
        <div className="flex flex-col md:flex-row items-center gap-4">      
          <img
           src="/logo_1.png"
           alt="Logo"
           width={200}
           height={200}
           className="object-contain w-32 md:w-[200px]"
          />

         <h1 className="text-2xl md:text-4xl font-bold">Sistema de Finanzas Personales</h1>
        </div>
        <div className="flex flex-col sm:flex-row items-center gap-3">
          {currentUser && (
            <div className="text-sm text-gray-700 sm:mr-3">
              <span className="font-medium">{currentUser.username}</span>
              <span className="text-xs text-gray-500 ml-2">({currentUser.role})</span>
            </div>
          )}
          <button
            onClick={handleLogout}
            className="bg-red-600 text-white px-4 py-2 rounded-lg font-semibold hover:bg-red-700 transition-all duration-200 w-full sm:w-auto"
          >
            Cerrar sesión
          </button>
        </div>
      </div>

      <div className="mt-4">
        <nav className="flex overflow-x-auto whitespace-nowrap border-b border-gray-200 -mb-px" role="tablist" aria-label="Secciones">
          <button
            role="tab"
            aria-selected={selectedTab === "dashboard"}
            onClick={() => setSelectedTab("dashboard")}
            className={`px-4 py-3 -mb-px border-b-2 ${selectedTab === "dashboard" ? "border-indigo-500 text-indigo-600 font-semibold" : "border-transparent text-gray-600"}`}>
            Dashboard
          </button>
          <button
            role="tab"
            aria-selected={selectedTab === "ahorro"}
            onClick={() => setSelectedTab("ahorro")}
            className={`ml-4 px-4 py-3 -mb-px border-b-2 ${selectedTab === "ahorro" ? "border-indigo-500 text-indigo-600 font-semibold" : "border-transparent text-gray-600"}`}>
            Ahorro
          </button>

          {currentUser?.role === "admin" && (
            <button
              role="tab"
              aria-selected={selectedTab === "usuarios"}
              onClick={() => setSelectedTab("usuarios")}
              className={`ml-4 px-4 py-3 -mb-px border-b-2 ${selectedTab === "usuarios" ? "border-indigo-500 text-indigo-600 font-semibold" : "border-transparent text-gray-600"}`}>
              Administrar Usuarios
            </button>
          )}
        </nav>
      </div>

      {selectedTab === "usuarios" && isAdmin() && (
        <div className="bg-white rounded-2xl shadow p-6 mt-6">
          <h2 className="text-2xl font-bold mb-4">Administración de Usuarios</h2>

          <div className="grid md:grid-cols-4 gap-4 mb-4">
            <input placeholder="Usuario" value={newUserName} onChange={(e) => setNewUserName(e.target.value)} className="border p-3 rounded-lg" />
            <input placeholder="Correo electrónico" value={newUserEmail} onChange={(e) => setNewUserEmail(e.target.value)} className="border p-3 rounded-lg" />
            <input placeholder="Contraseña" value={newUserPass} onChange={(e) => setNewUserPass(e.target.value)} className="border p-3 rounded-lg" />
            <select value={newUserRole} onChange={(e) => setNewUserRole(e.target.value)} className="border p-3 rounded-lg bg-white text-black">
              <option value="admin">Admin</option>
              <option value="user">user</option>
              <option value="viewer">Viewer</option>
            </select>
          </div>

          <div className="flex gap-2 mb-6">
            <button onClick={async () => { await addUser(newUserName, newUserPass, newUserRole, newUserEmail); setNewUserName(""); setNewUserPass(""); setNewUserEmail(""); }} className="bg-green-600 text-white px-4 py-2 rounded-lg">Crear Usuario</button>
          </div>

          <div className="space-y-3">
            {users.map((u) => (
              <div key={u.username} className="flex flex-col md:flex-row items-start md:items-center justify-between border rounded-lg p-3 gap-4">
                {editingUser === u.username ? (
                  <div className="w-full">
                    <div className="grid md:grid-cols-4 gap-3 mb-3">
                      <input className="border p-2 rounded-lg" value={editUserName} onChange={(e) => setEditUserName(e.target.value)} />
                      <input className="border p-2 rounded-lg" value={editUserEmail} onChange={(e) => setEditUserEmail(e.target.value)} placeholder="Correo" />
                      <input className="border p-2 rounded-lg" placeholder="Nueva contraseña (opcional)" value={editUserPass} onChange={(e) => setEditUserPass(e.target.value)} />
                      <select className="border p-2 rounded-lg bg-white text-black" value={editUserRole} onChange={(e) => setEditUserRole(e.target.value)}>
                        <option value="admin">Admin</option>
                        <option value="user">user</option>
                        <option value="viewer">Viewer</option>
                      </select>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button onClick={async () => {
                        // Guardar cambios
                        if (!currentUser || currentUser.role !== "admin") return alert("No tienes permisos para editar usuarios");
                        const existing = [...users];
                        const idx = existing.findIndex(x => x.username === u.username);
                        if (idx === -1) return;
                        // Validaciones
                        if (!editUserName) return alert("El nombre de usuario no puede quedar vacío");
                        // No permitir duplicados (a menos que sea el mismo usuario)
                        if (editUserName !== u.username && existing.find(x => x.username === editUserName)) return alert("Ya existe otro usuario con ese nombre");

                        const hashed = editUserPass ? await hashPassword(editUserPass) : existing[idx].password;

                        existing[idx] = { ...existing[idx], username: editUserName, email: editUserEmail || existing[idx].email, password: hashed, role: editUserRole };

                        // Si cambiamos el username, actualizar también session si corresponde
                        if (currentUser && currentUser.username === u.username) {
                          const updatedCurrent = { ...currentUser, username: editUserName, role: editUserRole };
                          setCurrentUser(updatedCurrent);
                          try { sessionStorage.setItem("finanzas_currentUser", JSON.stringify(updatedCurrent)); } catch (e) {}
                        }

                        saveUsers(existing);
                        addLog({ action: "edit_user", by: currentUser?.username, username: editUserName, previous: u.username, ts: new Date().toISOString() });
                        // Intentar actualizar también en Firebase Auth vía API server-side (si está configurada)
                        if (editUserPass || editUserName !== u.username) {
                          updateUserOnServer(u.username, editUserName, editUserPass || null, editUserRole).then((ok) => {
                            if (!ok) console.warn('API update-user no disponible o falló');
                          });
                        }
                        setEditingUser(null);
                        setEditUserName("");
                        setEditUserPass("");
                      }} className="bg-green-600 text-white px-3 py-1 rounded-lg">Guardar</button>
                      <button onClick={() => { setEditingUser(null); setEditUserName(""); setEditUserPass(""); }} className="bg-gray-500 text-white px-3 py-1 rounded-lg">Cancelar</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <p className="font-semibold">{u.username} <span className="text-sm text-gray-500">({u.role})</span></p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => { setEditingUser(u.username); setEditUserName(u.username); setEditUserRole(u.role || 'user'); setEditUserPass(''); }} className="bg-indigo-600 text-white px-3 py-1 rounded-lg">Editar</button>
                      <button onClick={() => deleteUser(u.username)} className="bg-red-600 text-white px-3 py-1 rounded-lg">Eliminar</button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {selectedTab === "ahorro" && (
        <div className="bg-white rounded-2xl shadow p-6 mt-6">
          <h2 className="text-2xl font-bold mb-4">Ahorros</h2>

          <div className="grid md:grid-cols-2 gap-4 mb-4 items-center">
            <div className="border rounded-xl p-4 bg-green-50">
              <p className="font-semibold text-black">Total Ahorros</p>
              <p className="text-2xl font-bold mt-2 text-black">${totalAhorros.toLocaleString()}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 justify-start md:justify-end">
              <select value={filtroAhorroSelect} onChange={(e) => { setFiltroAhorroSelect(e.target.value); setFiltroAhorroTexto(""); }} className="border p-2 rounded-lg bg-white text-black">
                <option value="">Filtrar por concepto (seleccionar)</option>
                {conceptosAhorro.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input placeholder="Filtrar por texto" value={filtroAhorroTexto} onChange={(e) => { setFiltroAhorroTexto(e.target.value); setFiltroAhorroSelect(""); }} className="border p-2 rounded-lg" />
              <button onClick={() => { setFiltroAhorroTexto(""); setFiltroAhorroSelect(""); }} className="bg-gray-300 px-3 py-2 rounded-lg">Reset</button>
            </div>
          </div>

          <div className="mt-4">
            {ahorrosFiltrados.length === 0 ? (
              <p className="text-gray-500">No hay gastos fijos marcados como ahorro.</p>
            ) : (
              <>
                { (filtroAhorroSelect || filtroAhorroTexto) && (
                  <div className="mb-4">
                    <div className="border rounded-xl p-4 bg-indigo-600 text-white inline-block">
                      <p className="font-semibold">Total (filtro)</p>
                      <p className="text-2xl font-bold mt-2">${totalAhorrosFiltrados.toLocaleString()}</p>
                    </div>
                  </div>
                )}

                <div className="grid md:grid-cols-1 gap-4">
                  {ahorrosFiltrados.map((a: any) => (
                    <div key={a.id} className="border rounded-lg p-4 bg-gray-800 text-white">
                      <div className="flex justify-between items-start">
                        <div>
                          <p className="font-semibold">{a.nombre}</p>
                          <p className="text-sm">Cuenta: {a.cuenta}</p>
                          <p className="text-sm">Fecha: {a.fecha ? new Date(a.fecha.seconds ? a.fecha.seconds * 1000 : a.fecha).toLocaleDateString() : '-'}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-xl font-bold">${Number(a.monto).toLocaleString()}</p>
                          <p className="text-sm">{a.comentario}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {selectedTab === "dashboard" && (
        <>
      {/* BOTONES DE GUARDAR Y EXPORTAR */}
      <div className="flex gap-4 flex-wrap">
        <button
          onClick={guardarReporte}
          className="bg-green-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-green-700 transition-all duration-300 hover:shadow-lg hover:-translate-y-1 active:scale-95"
        >
          💾 Guardar Reporte
        </button>
        <button
          onClick={exportarPDF}
          className="bg-purple-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-purple-700 transition-all duration-300 hover:shadow-lg hover:-translate-y-1 active:scale-95"
        >
          📄 Exportar a PDF
        </button>
        <button
          onClick={() => setMostrarGraficas(!mostrarGraficas)}
          className="bg-indigo-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-indigo-700 transition-all duration-300 hover:shadow-lg hover:-translate-y-1 active:scale-95"
        >
          {mostrarGraficas ? "📊 Ocultar Gráficas" : "📊 Ver Gráficas"}
        </button>
      </div>

      {/* CONTENIDO DEL REPORTE */}
      <div id="contenido-reporte" className="hidden-for-pdf">


      {/* MENÚ DE NAVEGACIÓN RÁPIDA */}
      <div className="sticky top-0 z-50 bg-white rounded-2xl shadow p-4 mb-6 flex flex-wrap gap-4">
        <a href="#resumen" className="font-semibold text-white">
          RESUMEN
        </a>

        <a href="#cuentas" className="font-semibold text-white">
          CUENTAS
        </a>

        <a href="#ingresos" className="font-semibold text-white">
          INGRESOS
        </a>

        <a href="#fijos" className="font-semibold text-white">
          GASTOS FIJOS
        </a>

        {/* AMEX eliminado de la navegación */}

        <a href="#pendientes" className="font-semibold text-white">
          GASTOS CON FECHA
        </a>

        <a href="#graficas" className="font-semibold text-white">
          GRAFICAS
        </a>
      </div>

      <div className="grid md:grid-cols-4 gap-6 mb-6">
        {/* FILTROS (Lado Izquierdo) */}
        <div className="bg-white rounded-2xl shadow p-6 flex flex-col gap-4 scroll-mt-32 md:col-span-1">
          <h2 className="text-xl font-bold mb-2 text-gray-800">Filtros</h2>
          <select
            value={mes}
            onChange={(e) => setMes(e.target.value)}
            className="border p-3 rounded-lg bg-white text-black focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all outline-none"
          >
            <option>Abril</option>
            <option>Mayo</option>
            <option>Junio</option>
            <option>Julio</option>
            <option>Agosto</option>
            <option>Septiembre</option>
            <option>Octubre</option>
            <option>Noviembre</option>
            <option>Diciembre</option>
          </select>

          <select
            value={quincena}
            onChange={(e) => setQuincena(e.target.value)}
            className="border p-3 rounded-lg bg-white text-black focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all outline-none"
          >
            <option value="1">Primera Quincena</option>
            <option value="2">Segunda Quincena</option>
          </select>
        </div>

        {/* RESUMEN GENERAL (Lado Derecho) */}
        <div id="resumen" className="bg-white rounded-2xl shadow p-6 scroll-mt-32 md:col-span-3">
          <h2 className="text-2xl font-bold mb-6">Resumen General</h2>
          <div className="grid md:grid-cols-3 gap-4 h-full content-start">
            <ResumenCard title="Total Ingresos" value={totalIngresos} bgColor="bg-gradient-to-br from-green-50 to-green-100" icon="💰" />
            <ResumenCard title="Total Gastos" value={totalGastos} bgColor="bg-gradient-to-br from-red-50 to-red-100" icon="💸" />
            <ResumenCard title="Total Libre" value={totalDisponible} bgColor="bg-gradient-to-br from-blue-50 to-blue-100" icon="✨" />
          </div>
        </div>
      </div>

      {/* GRÁFICAS DE GASTOS POR MES */}
      {mostrarGraficas && (
        <div id="graficas" className="bg-white rounded-2xl shadow p-6 scroll-mt-32">
          <h2 className="text-2xl font-bold mb-6">📊 Análisis de Gastos por Mes</h2>
          
          <div className="grid md:grid-cols-2 gap-6">
            {/* GRÁFICA DE BARRAS - GASTOS VS INGRESOS */}
            <div className="border rounded-xl p-4">
              <h3 className="text-lg font-semibold mb-4">Gastos vs Ingresos</h3>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={datosGraficasMeses}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="nombre" />
                  <YAxis />
                  <Tooltip formatter={(value) => `$${Number(value || 0).toLocaleString()}`} />
                  <Legend />
                  <Bar dataKey="ingresos" fill="#10b981" name="Ingresos" />
                  <Bar dataKey="gastos" fill="#ef4444" name="Gastos" />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* GRÁFICA DE LÍNEAS - DINERO DISPONIBLE */}
            <div className="border rounded-xl p-4">
              <h3 className="text-lg font-semibold mb-4">Dinero Disponible</h3>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={datosGraficasMeses}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="nombre" />
                  <YAxis />
                  <Tooltip formatter={(value) => `$${Number(value || 0).toLocaleString()}`} />
                  <Legend />
                  <Line 
                    type="monotone" 
                    dataKey="disponible" 
                    stroke="#3b82f6" 
                    strokeWidth={2}
                    name="Disponible"
                    dot={{ fill: '#3b82f6', r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* FRAME CUENTAS */}
      <div id="cuentas" className="bg-white rounded-2xl shadow p-6 scroll-mt-32">
        <h2 className="text-2xl font-bold mb-6">Frame de Cuentas</h2>

        <div className="grid md:grid-cols-5 gap-4">
          <div className="md:col-span-5 mb-4">
            <label className="block text-sm font-semibold mb-2">Agregar nueva cuenta</label>
            <div className="flex gap-2">
              <input placeholder="Nombre cuenta (ej: AMEX)" value={newAccountKey} onChange={(e) => setNewAccountKey(e.target.value)} className="border p-2 rounded-lg flex-1" />
              <input placeholder="Saldo inicial" value={newAccountValue} onChange={(e) => setNewAccountValue(e.target.value)} className="border p-2 rounded-lg w-40" />
              <button onClick={addAccount} className="bg-green-600 text-white px-4 py-2 rounded-lg">Agregar</button>
            </div>
          </div>

          {Object.keys(cuentas).map((key) => (
            <div key={key}>
              <label className="block text-sm font-semibold mb-2">{String(key).replace(/_/g, ' ').toUpperCase()}</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  placeholder="0"
                  value={(cuentas as any)[key]}
                  onChange={(e) => actualizarCuenta(key, e.target.value)}
                  className="w-full border p-3 rounded-lg"
                />
                <button onClick={() => removeAccount(key)} className="bg-red-600 text-white px-3 py-2 rounded-lg">Eliminar</button>
              </div>
            </div>
          ))}
        </div>
        <button
          onClick={guardarCuentasFirebase}
          className="bg-green-600 text-white px-6 py-3 rounded-lg mt-4 font-semibold hover:bg-green-700 transition-all duration-300 hover:shadow-lg hover:-translate-y-1 active:scale-95"
        >
          Guardar Cuentas
        </button>
        <div className="grid md:grid-cols-3 gap-4 mt-6">
          <ResumenCard title="Total de Cuentas" value={totalCuentas} bgColor="bg-gradient-to-br from-green-50 to-green-100" icon="🏦" />
          <ResumenCard title="Pendientes por pagar" value={totalGastos} bgColor="bg-gradient-to-br from-red-50 to-red-100" icon="🗓️" />
          <ResumenCard title="Dinero Disponible" value={dineroLibreActual} bgColor="bg-gradient-to-br from-blue-50 to-blue-100" icon="✨" />
        </div>
      </div>

      {/* INGRESOS */}
      <div id="ingresos" className="bg-white rounded-2xl shadow p-6 scroll-mt-32 mb-6">
        <h2 className="text-2xl font-bold mb-6">1. Ingresos</h2>

        <div className="grid md:grid-cols-2 gap-4">
          <input
            placeholder="Nombre del ingreso"
            value={nuevoIngreso.nombre}
            onChange={(e) =>
              setNuevoIngreso({ ...nuevoIngreso, nombre: e.target.value })
            }
            className="border p-3 rounded-lg"
          />

          <input
            type="number"
            placeholder="Monto"
            value={nuevoIngreso.monto}
            onChange={(e) =>
              setNuevoIngreso({ ...nuevoIngreso, monto: e.target.value })
            }
            className="border p-3 rounded-lg"
          />
        </div>

        <button
          onClick={agregarIngreso}
          className="bg-blue-600 text-white px-6 py-3 rounded-lg mt-4 font-semibold hover:bg-blue-700 transition-all duration-300 hover:shadow-lg hover:-translate-y-1 active:scale-95"
        >
          Guardar Ingreso
        </button>

        <div className="mt-6 grid md:grid-cols-3 gap-4">
          {ingresos.map((item) => (
            <div key={item.id}>
              {editandoIngreso === item.id ? (
                <div className="border rounded-xl p-4 bg-gray-100 space-y-3">
                  <input
                    placeholder="Nombre"
                    value={datosEdicionIngreso.nombre}
                    onChange={(e) =>
                      setDatosEdicionIngreso({
                        ...datosEdicionIngreso,
                        nombre: e.target.value,
                      })
                    }
                    className="w-full border p-2 rounded-lg"
                  />
                  <input
                    type="number"
                    placeholder="Monto"
                    value={datosEdicionIngreso.monto}
                    onChange={(e) =>
                      setDatosEdicionIngreso({
                        ...datosEdicionIngreso,
                        monto: e.target.value,
                      })
                    }
                    className="w-full border p-2 rounded-lg"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={guardarEdicionIngreso}
                      className="bg-green-600 text-white px-4 py-2 rounded-lg flex-1 hover:bg-green-700 transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95"
                    >
                      Guardar Cambios
                    </button>
                    <button
                      onClick={cancelarEdicionIngreso}
                      className="bg-gray-500 text-white px-4 py-2 rounded-lg flex-1 hover:bg-gray-600 transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="border rounded-xl p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div>
                    <p className="font-semibold">{item.nombre}</p>
                    <p>${item.monto}</p>
                    {item.fecha && <p className="text-sm text-gray-500">{new Date(item.fecha.seconds ? item.fecha.seconds * 1000 : item.fecha).toLocaleDateString()}</p>}
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => iniciarEdicionIngreso(item)}
                      className="bg-blue-600 text-white px-3 py-2 rounded-lg text-sm hover:bg-blue-700 transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => eliminarIngreso(item.id)}
                      className="bg-red-600 text-white px-3 py-2 rounded-lg text-sm hover:bg-red-700 transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* GASTOS FIJOS */}
      <div id="fijos" className="bg-white rounded-2xl shadow p-6 scroll-mt-32">
        <h2 className="text-2xl font-bold mb-6">2. Gastos Fijos</h2>

        <div className="grid md:grid-cols-2 gap-4">
          <input
            placeholder="Nombre gasto fijo"
            value={nuevoGastoFijo.nombre}
            onChange={(e) =>
              setNuevoGastoFijo({ ...nuevoGastoFijo, nombre: e.target.value })
            }
            className="border p-3 rounded-lg"
          />

          <input
            type="number"
            placeholder="Monto"
            value={nuevoGastoFijo.monto}
            onChange={(e) =>
              setNuevoGastoFijo({ ...nuevoGastoFijo, monto: e.target.value })
            }
            className="border p-3 rounded-lg"
          />

          <select
            value={nuevoGastoFijo.cuenta}
            onChange={(e) =>
              setNuevoGastoFijo({ ...nuevoGastoFijo, cuenta: e.target.value })
            }
            className="border p-3 rounded-lg bg-white text-black"
          >
            <option>BBVA</option>
            <option>HEY</option>
            <option>PLATA</option>
            <option>AMEX</option>
            <option>EFECTIVO</option>
          </select>

          <input
            placeholder="Comentario"
            value={nuevoGastoFijo.comentario}
            onChange={(e) =>
              setNuevoGastoFijo({ ...nuevoGastoFijo, comentario: e.target.value })
            }
            className="border p-3 rounded-lg"
          />
        </div>

        <button
          onClick={agregarGastoFijo}
          className="bg-orange-600 text-white px-6 py-3 rounded-lg mt-4 font-semibold hover:bg-orange-700 transition-all duration-300 hover:shadow-lg hover:-translate-y-1 active:scale-95"
        >
          Guardar Gasto Fijo
        </button>

        <div className="mt-4 mb-6">
          <div className="border rounded-xl p-3 bg-yellow-50 inline-block">
            <p className="font-semibold text-sm">Total AMEX</p>
            <p className="text-lg font-bold text-yellow-700">${totalAmexFijos.toLocaleString()}</p>
          </div>
        </div>

        <div className="mt-6 grid md:grid-cols-3 gap-4">
            {/* Tarjeta AMEX removida */}
          {gastosFijos.map((item) => (
            <div key={item.id}>
              {editandoGastoFijo === item.id ? (
                <div className="border rounded-xl p-4 bg-gray-100 space-y-3">
                  <input
                    placeholder="Nombre gasto fijo"
                    value={datosEdicionGastoFijo.nombre}
                    onChange={(e) =>
                      setDatosEdicionGastoFijo({
                        ...datosEdicionGastoFijo,
                        nombre: e.target.value,
                      })
                    }
                    className="w-full border p-2 rounded-lg"
                  />
                  <input
                    type="number"
                    placeholder="Monto"
                    value={datosEdicionGastoFijo.monto}
                    onChange={(e) =>
                      setDatosEdicionGastoFijo({
                        ...datosEdicionGastoFijo,
                        monto: e.target.value,
                      })
                    }
                    className="w-full border p-2 rounded-lg"
                  />
                  <select
                    value={datosEdicionGastoFijo.cuenta}
                    onChange={(e) =>
                      setDatosEdicionGastoFijo({
                        ...datosEdicionGastoFijo,
                        cuenta: e.target.value,
                      })
                    }
                    className="w-full border p-2 rounded-lg bg-white text-black"
                  >
                    <option>BBVA</option>
                    <option>HEY</option>
                    <option>PLATA</option>
                    <option>AMEX</option>
                    <option>EFECTIVO</option>
                  </select>
                  <input
                    placeholder="Comentario"
                    value={datosEdicionGastoFijo.comentario}
                    onChange={(e) =>
                      setDatosEdicionGastoFijo({
                        ...datosEdicionGastoFijo,
                        comentario: e.target.value,
                      })
                    }
                    className="w-full border p-2 rounded-lg"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={guardarEdicionGastoFijo}
                      className="bg-green-600 text-white px-4 py-2 rounded-lg flex-1 hover:bg-green-700 transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95"
                    >
                      Guardar Cambios
                    </button>
                    <button
                      onClick={cancelarEdicionGastoFijo}
                      className="bg-gray-500 text-white px-4 py-2 rounded-lg flex-1 hover:bg-gray-600 transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="border rounded-xl p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div>
                    <p className="font-semibold">{item.nombre}</p>
                    <p>${item.monto}</p>
                    <p>{item.cuenta}</p>
                    <p>{item.comentario}</p>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => iniciarEdicionGastoFijo(item)}
                      className="bg-blue-600 text-white px-3 py-2 rounded-lg text-sm hover:bg-blue-700 transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => toggleCompletadoFijo(item.id)}
                      className={`px-4 py-2 rounded-lg text-white transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95 ${
                        item.completado ? "bg-green-600 hover:bg-green-700" : "bg-gray-500 hover:bg-gray-600"
                      }`}
                    >
                      {item.completado ? "Cumplido" : "Pendiente"}
                    </button>
                    <button
                      onClick={() => eliminarGastoFijo(item.id)}
                      className="bg-red-600 text-white px-3 py-2 rounded-lg text-sm hover:bg-red-700 transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* GASTOS PENDIENTES */}
      <div id="pendientes" className="bg-white rounded-2xl shadow p-6 scroll-mt-32">
        <h2 className="text-2xl font-bold mb-6">3. Gastos con Fecha</h2>

        <div className="grid md:grid-cols-2 gap-4">
          <input
            placeholder="Nombre del gasto"
            value={nuevoGasto.nombre}
            onChange={(e) =>
              setNuevoGasto({ ...nuevoGasto, nombre: e.target.value })
            }
            className="border p-3 rounded-lg"
          />

          <input
            type="number"
            placeholder="Monto"
            value={nuevoGasto.monto}
            onChange={(e) =>
              setNuevoGasto({ ...nuevoGasto, monto: e.target.value })
            }
            className="border p-3 rounded-lg"
          />

          <DateInput
            value={nuevoGasto.fecha}
            onChange={(e) =>
              setNuevoGasto({ ...nuevoGasto, fecha: e.target.value })
            }
            name="nuevoGastoFecha"
          />

          <select
            value={nuevoGasto.cuenta}
            onChange={(e) =>
              setNuevoGasto({ ...nuevoGasto, cuenta: e.target.value })
            }
            className="border p-3 rounded-lg bg-white text-black"
          >
            <option>BBVA</option>
            <option>HEY</option>
            <option>PLATA</option>
            {/* AMEX eliminada */}
            <option>EFECTIVO</option>
          </select>

          <input
            placeholder="Comentario"
            value={nuevoGasto.comentario}
            onChange={(e) =>
              setNuevoGasto({ ...nuevoGasto, comentario: e.target.value })
            }
            className="border p-3 rounded-lg md:col-span-2"
          />
        </div>

        <button
          onClick={agregarGastoPendiente}
          className="bg-red-600 text-white px-6 py-3 rounded-lg mt-4 font-semibold hover:bg-red-700 transition-all duration-300 hover:shadow-lg hover:-translate-y-1 active:scale-95"
        >
          Guardar Gasto
        </button>

        <div className="mt-6 grid md:grid-cols-3 gap-4">
          {gastosPendientes.map((item) => (
            <div key={item.id}>
              {editandoGastoPendiente === item.id ? (
                <div className="border rounded-xl p-4 bg-gray-100 space-y-3">
                  <input
                    placeholder="Nombre del gasto"
                    value={datosEdicionGastoPendiente.nombre}
                    onChange={(e) =>
                      setDatosEdicionGastoPendiente({
                        ...datosEdicionGastoPendiente,
                        nombre: e.target.value,
                      })
                    }
                    className="w-full border p-2 rounded-lg"
                  />
                  <input
                    type="number"
                    placeholder="Monto"
                    value={datosEdicionGastoPendiente.monto}
                    onChange={(e) =>
                      setDatosEdicionGastoPendiente({
                        ...datosEdicionGastoPendiente,
                        monto: e.target.value,
                      })
                    }
                    className="w-full border p-2 rounded-lg"
                  />
                  <DateInput
                    value={datosEdicionGastoPendiente.fecha}
                    onChange={(e) =>
                      setDatosEdicionGastoPendiente({
                        ...datosEdicionGastoPendiente,
                        fecha: e.target.value,
                      })
                    }
                    name="editGastoFecha"
                  />
                  <select
                    value={datosEdicionGastoPendiente.cuenta}
                    onChange={(e) =>
                      setDatosEdicionGastoPendiente({
                        ...datosEdicionGastoPendiente,
                        cuenta: e.target.value,
                      })
                    }
                    className="w-full border p-2 rounded-lg bg-white text-black"
                  >
                    <option>BBVA</option>
                    <option>HEY</option>
                    <option>PLATA</option>
                    {/* AMEX eliminada */}
                    <option>EFECTIVO</option>
                  </select>
                  <input
                    placeholder="Comentario"
                    value={datosEdicionGastoPendiente.comentario}
                    onChange={(e) =>
                      setDatosEdicionGastoPendiente({
                        ...datosEdicionGastoPendiente,
                        comentario: e.target.value,
                      })
                    }
                    className="w-full border p-2 rounded-lg"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={guardarEdicionGastoPendiente}
                      className="bg-green-600 text-white px-4 py-2 rounded-lg flex-1 hover:bg-green-700 transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95"
                    >
                      Guardar Cambios
                    </button>
                    <button
                      onClick={cancelarEdicionGastoPendiente}
                      className="bg-gray-500 text-white px-4 py-2 rounded-lg flex-1 hover:bg-gray-600 transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <div className="border rounded-xl p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                  <div>
                    <p className="font-semibold">{item.nombre}</p>
                    <p>${item.monto}</p>
                    <p>{obtenerFechaConDia(item.fecha)}</p>
                    <p>{item.cuenta}</p>
                    <p>{item.comentario}</p>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => iniciarEdicionGastoPendiente(item)}
                      className="bg-blue-600 text-white px-3 py-2 rounded-lg text-sm hover:bg-blue-700 transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => toggleCompletado(item.id)}
                      className={`px-4 py-2 rounded-lg text-white transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95 ${
                        item.completado ? "bg-green-600 hover:bg-green-700" : "bg-gray-500 hover:bg-gray-600"
                      }`}
                    >
                      {item.completado ? "Cumplido" : "Pendiente"}
                    </button>
                    <button
                      onClick={() => eliminarGastoPendiente(item.id)}
                      className="bg-red-600 text-white px-3 py-2 rounded-lg text-sm hover:bg-red-700 transition-all duration-300 hover:shadow-md hover:-translate-y-0.5 active:scale-95"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Tarjeta AMEX eliminada (sección removida) */}
      </div> {/* Cierre de contenido-reporte */}
        </>
      )}
    </main>
  );
}

function ResumenCard({
  title,
  value,
  bgColor = "bg-gray-50",
  icon, // Nueva prop para el icono
}: {
  title: string;
  value: number;
  bgColor?: string;
  icon?: React.ReactNode; // Tipo para el icono
}) {
  return (
    <div className={`relative border border-gray-200 rounded-xl p-5 shadow-md transition-all duration-300 hover:shadow-lg hover:-translate-y-1 ${bgColor}`}>
      <div className="flex items-center justify-between mb-2">
        <p className="font-semibold text-gray-800 text-lg">{title}</p>
        {icon && <div className="text-2xl text-gray-600">{icon}</div>} {/* Renderiza el icono */}
      </div>
      <p className="text-3xl font-bold text-gray-900">${value.toLocaleString()}</p>
    </div>
  );
}

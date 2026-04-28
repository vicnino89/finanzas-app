import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { oldUsername, newUsername, newPassword, role } = body || {};

  // Intentamos cargar firebase-admin dinámicamente para evitar fallos en dev si no está instalado
  let admin: any;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    admin = require('firebase-admin');
  } catch (e) {
    return new NextResponse('firebase-admin no está instalado en el servidor', { status: 501 });
  }

  if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
    return new NextResponse('FIREBASE_SERVICE_ACCOUNT no configurado en variables de entorno', { status: 501 });
  }

  try {
    if (!admin.apps || admin.apps.length === 0) {
      const parsed = typeof process.env.FIREBASE_SERVICE_ACCOUNT === 'string'
        ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
        : process.env.FIREBASE_SERVICE_ACCOUNT;
      admin.initializeApp({ credential: admin.credential.cert(parsed) });
    }
  } catch (e: any) {
    return new NextResponse('Error inicializando firebase-admin: ' + String(e.message || e), { status: 500 });
  }

  try {
    const oldEmail = `${oldUsername}@finanzas.local`;
    const userRecord = await admin.auth().getUserByEmail(oldEmail);
    const updates: any = {};
    if (newUsername) updates.email = `${newUsername}@finanzas.local`;
    if (newPassword) updates.password = String(newPassword);

    // Actualiza email/contraseña si corresponde
    if (Object.keys(updates).length > 0) {
      await admin.auth().updateUser(userRecord.uid, updates);
    }

    // Opcional: asignar role como custom claim
    if (role) {
      await admin.auth().setCustomUserClaims(userRecord.uid, { role });
    }

    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return new NextResponse('Error actualizando usuario: ' + String(e.message || e), { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import admin, { adminDb } from '@/lib/firebaseAdmin';

function bufferToBase64Url(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let str = '';
  for (const b of bytes) str += String.fromCharCode(b);
  return Buffer.from(str, 'binary').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const username = (body.username || '').toString();
    if (!username) return NextResponse.json({ error: 'username required' }, { status: 400 });

    const url = new URL(req.url);
    const rpID = url.hostname;

    const opts = generateRegistrationOptions({
      rpName: 'Finanzas App',
      rpID,
      userID: username,
      userName: username,
      userDisplayName: username,
      attestationType: 'none',
      authenticatorSelection: {
        userVerification: 'required',
        authenticatorAttachment: 'platform',
      },
    });

    // Save challenge server-side (in Firestore via firebase-admin)
    await adminDb.collection('webauthnChallenges').doc(username).set({ challenge: opts.challenge, createdAt: admin.firestore.FieldValue.serverTimestamp() });

    return NextResponse.json(opts);
  } catch (e: any) {
    console.error(e);
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 });
  }
}

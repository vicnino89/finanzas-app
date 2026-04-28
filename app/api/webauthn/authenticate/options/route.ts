import { NextResponse } from 'next/server';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import admin, { adminDb } from '@/lib/firebaseAdmin';

function base64UrlToBuffer(base64url: string) {
  const pad = (4 - (base64url.length % 4)) % 4;
  const base64 = (base64url + '='.repeat(pad)).replace(/-/g, '+').replace(/_/g, '/');
  const str = Buffer.from(base64, 'base64').toString('binary');
  const buf = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) buf[i] = str.charCodeAt(i);
  return buf.buffer;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const username = (body.username || '').toString();
    if (!username) return NextResponse.json({ error: 'username required' }, { status: 400 });

    // load credentials for user (server-side)
    const credSnap = await adminDb.collection('webauthnCredentials').doc(username).get();
    if (!credSnap.exists) return NextResponse.json({ error: 'no credentials' }, { status: 404 });
    const cred = credSnap.data() as any;
    const allowCreds = [
      {
        id: base64UrlToBuffer(cred.credentialID as string),
        type: 'public-key',
        transports: ['internal'],
      },
    ];

    const opts = generateAuthenticationOptions({
      allowCredentials: allowCreds as any,
      userVerification: 'required',
    });

    // save challenge server-side
    await adminDb.collection('webauthnChallenges').doc(username).set({ challenge: opts.challenge, createdAt: admin.firestore.FieldValue.serverTimestamp() });

    return NextResponse.json(opts);
  } catch (e: any) {
    console.error(e);
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import { verifyRegistrationResponse } from '@simplewebauthn/server';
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
    const attestationResponse = body.attestationResponse;
    if (!username || !attestationResponse) return NextResponse.json({ error: 'missing fields' }, { status: 400 });

    const url = new URL(req.url);
    const rpID = url.hostname;
    const origin = url.origin;

    const chSnap = await adminDb.collection('webauthnChallenges').doc(username).get();
    if (!chSnap.exists) return NextResponse.json({ error: 'no challenge found' }, { status: 400 });
    const expectedChallenge = chSnap.data()?.challenge;

    const verification = await verifyRegistrationResponse({
      response: attestationResponse,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
    } as any);

    if (!verification.verified) return NextResponse.json({ verified: false }, { status: 403 });

    const { registrationInfo } = verification as any;
    if (!registrationInfo) return NextResponse.json({ verified: false }, { status: 500 });

    const credID = registrationInfo.credentialID;
    const pubKey = registrationInfo.credentialPublicKey;
    const counter = registrationInfo.counter || 0;

    // store credential for user (server-side)
    await adminDb.collection('webauthnCredentials').doc(username).set({
      credentialID: Buffer.from(new Uint8Array(credID as ArrayBuffer)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
      publicKey: Buffer.from(new Uint8Array(pubKey as ArrayBuffer)).toString('base64'),
      counter,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ verified: true });
  } catch (e: any) {
    console.error(e);
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 });
  }
}

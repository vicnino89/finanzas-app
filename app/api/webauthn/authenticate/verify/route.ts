import { NextResponse } from 'next/server';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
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
    const assertionResponse = body.assertionResponse;
    if (!username || !assertionResponse) return NextResponse.json({ error: 'missing fields' }, { status: 400 });

    const url = new URL(req.url);
    const rpID = url.hostname;
    const origin = url.origin;

    const chSnap = await adminDb.collection('webauthnChallenges').doc(username).get();
    if (!chSnap.exists) return NextResponse.json({ error: 'no challenge found' }, { status: 400 });
    const expectedChallenge = chSnap.data()?.challenge;

    const credSnap = await adminDb.collection('webauthnCredentials').doc(username).get();
    if (!credSnap.exists) return NextResponse.json({ error: 'no credentials stored' }, { status: 404 });
    const cred = credSnap.data() as any;

    const verification = await verifyAuthenticationResponse({
      response: assertionResponse,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      authenticator: {
        credentialPublicKey: base64UrlToBuffer(cred.publicKey as string),
        credentialID: base64UrlToBuffer(cred.credentialID as string),
        counter: cred.counter || 0,
      } as any,
    } as any);

    if (!verification.verified) return NextResponse.json({ verified: false }, { status: 403 });

    // update counter (server-side)
    const newCounter = verification.authenticationInfo?.newCounter ?? cred.counter ?? 0;
    await adminDb.collection('webauthnCredentials').doc(username).set({ ...cred, counter: newCounter, lastAuthAt: admin.firestore.FieldValue.serverTimestamp() });

    return NextResponse.json({ verified: true });
  } catch (e: any) {
    console.error(e);
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 });
  }
}

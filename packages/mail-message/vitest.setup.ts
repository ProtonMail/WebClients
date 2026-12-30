import './vitest.typedArrays';
import '@proton/vitest-config/setup';
import { atob, btoa } from 'node:buffer';

// happy-dom's atob rejects the base64 chunks OpenPGP decodes, Node's does not
globalThis.atob = atob;
globalThis.btoa = btoa;

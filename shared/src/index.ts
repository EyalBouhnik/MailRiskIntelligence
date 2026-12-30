/**
 * @mri/contracts - frozen transport contracts shared by server and web.
 *
 * Source-only package: there is no build step. The server runs it through tsx and
 * Vite bundles it directly from source.
 *
 * ARCHITECT-OWNED. Implementation agents import from here and must not edit any
 * file in this package. If a contract blocks you, stop and request a change.
 */
export * from './common.js';
export * from './limits.js';
export * from './mail.js';
export * from './extraction.js';
export * from './risk.js';
export * from './processing.js';
export * from './graph.js';
export * from './api.js';

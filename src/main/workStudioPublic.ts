/**
 * Public halves of the studio's work-package keys (1.0.57). In BOTH apps:
 * the operator encrypts every package to STUDIO_WORK_BOX_PUBLIC and accepts a
 * package as "from the studio" only when STUDIO_WORK_SIGN_PUBLIC signed it.
 * The secret halves are in src/main/workStudioKey.ts (studio build only).
 */
export const STUDIO_WORK_KEY_ID = "studio-1";

/** Ed25519 public key, raw 32 bytes (base64). */
export const STUDIO_WORK_SIGN_PUBLIC = "L/HpBYVNwRUX2UFvkO9UbwqzR/fCI2R4iw8YugRLtvM=";

/** X-Wing (ML-KEM-768 + X25519) public key, 1216 bytes (base64). */
export const STUDIO_WORK_BOX_PUBLIC =
  "P/MDX5F9BQthgepd/Rqa7fxRAnAMW+TFf3FdCGkh66EgH4g7dlRQLCc+T8MUzmNtsLeFn3Cw5VXEVJQXLwBVHMaQKaQhC9KE/ow5" +
  "DZWVHFfP9hhfU9ZpkDMjPYJewcBE8qRETeUW1SIUuZTC0eR45EOLfSOQx3o5C4YlfScZK7KOtGNuxgWXPetC2mrFUZecmlkL2fyI" +
  "BnE5QLoZDRtWv0sqCNIDtaZyiCSvpgWTRGRbKowoDwI+TJIIL8F8TNgL73gv9hKwOUYsXdRtqqMZdEplOVCM3fdeOXmKqQsisPVH" +
  "jXeLL7VTW7STUnnLlYN9ZlCsK7AUTJOFLDVi1iZDAWYrkBg7xOW8F1saNIFVa0LGjlnBVIUEOoAzi5l6VQJguaKmE5qf2Cx6zzin" +
  "UTSXI+l7Qtx9KzeYeumSG+kR4bmNwBqyI3W64MMBj4mXwIpRFpaU/fRaU6GW/5cYC6ICiGquNKy2LwDJzqEJNZOml8m0UupkaoxB" +
  "o4x/UowPYQqbr6VqGiZUleZRsvk+ZaCpQ8WNOGUJjoejOLZijeXGbnOo91CMQeRz0Wh87gZzo9iFrYZsy6IiNoSp6lhTc9oMx0kF" +
  "B4svFjFQarsToCW55Tt9q7GbPNdsPJXH6WFq2exGGkGxyRgf+UwZd0cynpd/G3eFU3rJZ2lY/ApdtgAy3hG4MEy/hrlK9bXJiZUB" +
  "y4lBFRnOxeZwbKtA8QsCXZukz4JoBsV5xyUmHtxOVgY7JLcwp/aVBPcPLrBRFYouIQdZLalCeEOnqxZcnijMoLed0mQj8+MavfEG" +
  "PxQmq2waPqi8xFQ6JvTENXxTCYIOstpSUwuJ7JR0LWsoSRZUtCUQRsu9QiAgEEI09pB3MiiqTZBN4+WW5IdQ42qhdKBaB4GLL5oG" +
  "3GeiCEGwXxl1NxBEEnjINyU4lIIBd5EPePc2tnvPU0k780JLmyF34WJfWOYiCbeiY2trqzcZ/ggC5lw/txiw/0i/VIEfWBAcTzBO" +
  "jfWvwzK+rlmXkqJ52WiUakvJwXGvUmGq7JIsMkgpxcOU+6mqVfMeT0wR07JZNxePzXVIqmJshGCqJSHOK2gqIpFj7fk2KSUKK4Zs" +
  "d5phhQQl3klcgdCRHFCkQ/CohqcJ7+PMWXkm+BS15IhH+5MKRtNMwESt9WQ0KVRRw2sNEGGcLlWRIhRyWWyhPDJGJoS0Ncsz82ZB" +
  "VFJccjZeB+IqYDwJQhmee2IFIoBXXfqCv9LKCeBBodqE+8FJ8GJM0ZWuVrFhcBgInlTCc/wTe3JA1KRXTlB/AgM/nrICdQtWMFq8" +
  "Une+9Xqox1xqN3EIgbWkniNUZEk+L5JL/nGR6gt4XOy5DTqgJ/S4OgGX/DM9ZftEfgctFEkk1BxEXvwxIIaJWgs2/ulW2XW9AmW/" +
  "sLpdkmc/V2uVPQSWpiau0PQPKkl8CKmp/Aozv7e9JfseUIGfJMYM2dikvDM3YoyyrsUzsJfPizFvmnYLujasapQvr2uRy7eDFndE" +
  "08SFf+tKM2ICpOQXhAs6fgwTkUGitSQjoHqtnV/h+QUV8kVryVR6hVdP5XtCkWIFsfC8zWiDmFo+7aSbdYWNts7qB1c0KdlddQSy" +
  "sjIsq0vQDfW9p8UkPZzyQg==";

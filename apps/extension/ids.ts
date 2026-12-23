/**
 * Fixed ids for development, so that the address that a sign-in returns to never changes. The
 * key is a public one. Its private half was thrown away, because only the store
 * signs what people install.
 */
export const CHROME_KEY =
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAoAqBrF5xQYTT4j84x3SSEKRteWHZOg+hpeXWowPK+2pwH2/z/IQqzcsKq99hok/jqelFf25vtyZkBcyzw36WMjUFbJxWbXCDRfpBuMs09yc+sE1j56w6tCGN4NeYgc8ttiJiFEslNO7Ze8vL4BUdbSAKwhIFTASbdBtfntGmsmytXRzljBoMCt1vtiaqOMYVBGCXEesRFIq151RcJcx4YEbezMR8f0coaXLIzo16x/Xk1kYEGOS+nvjYjVjgunoRRssLI+DWXgHD49yKPPh/5Yirl0Rt/E2Rvt+iOVK5uLN5R4dXsoOBUA4e0y03DK8Kt333k3XQub8QU144FaqkiQIDAQAB";

/**
 * Mozilla gives an id to whoever uploads it first, so a stranger could take this
 * one. The id of the store stays out of this repository until it is ours.
 */
export const FIREFOX_ID = "extension@usetarsee.com";

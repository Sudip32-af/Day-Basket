package com.daybasket.market;
public final class OriginPolicyTest {
  public static void main(String[] args) {
    String[] good={"https://day-basket.netlify.app/","https://day-basket.netlify.app/shop.html?x=1","https://DAY-BASKET.NETLIFY.APP:443/checkout.html"};
    String[] bad={"http://day-basket.netlify.app","https://day-basket.netlify.app.evil.test","https://evil.test/day-basket.netlify.app","https://day-basket.netlify.app@evil.test/","https://evil.test@day-basket.netlify.app/","https://day-basket.netlify.app:8443","file:///data/local/tmp/x","javascript:alert(1)","content://day-basket.netlify.app/","https://day-basket.netlify.app%2eevil.test","https://day-basket.netlify.app\\@evil.test","//day-basket.netlify.app/","https://","https://day-basket.netlify.app./",null};
    for(String v:good)if(!OriginPolicy.isTrusted(v))throw new AssertionError("Rejected "+v);
    for(String v:bad)if(OriginPolicy.isTrusted(v))throw new AssertionError("Accepted "+v);
    if(!OriginPolicy.isTrustedOrigin("https://day-basket.netlify.app")||OriginPolicy.isTrustedOrigin("https://day-basket.netlify.app/foo"))throw new AssertionError("Origin scope");
    if(!OriginPolicy.isExternalHttps("https://example.com/")||OriginPolicy.isExternalHttps("intent://foo")||OriginPolicy.isExternalHttps(good[0]))throw new AssertionError("External link");
    System.out.println("PASS "+(good.length+bad.length+5)+" URL security checks");
  }
}

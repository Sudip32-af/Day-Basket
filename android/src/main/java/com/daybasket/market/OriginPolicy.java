package com.daybasket.market;

import java.net.URI;
import java.net.URISyntaxException;

public final class OriginPolicy {
    public static final String HOME = "https://day-basket.netlify.app/";
    private static final String HOST = "day-basket.netlify.app";

    private OriginPolicy() {}

    static URI parseHttps(String value) {
        if (value == null || value.length() > 8192) return null;
        try {
            URI u = new URI(value);
            if (!"https".equalsIgnoreCase(u.getScheme()) || u.isOpaque() || u.getHost() == null
                    || u.getRawUserInfo() != null || (u.getPort() != -1 && u.getPort() != 443)) return null;
            return u;
        } catch (URISyntaxException | IllegalArgumentException e) { return null; }
    }

    public static boolean isTrusted(String value) {
        URI u = parseHttps(value);
        return u != null && HOST.equalsIgnoreCase(u.getHost());
    }

    public static boolean isExternalHttps(String value) {
        URI u = parseHttps(value);
        return u != null && !HOST.equalsIgnoreCase(u.getHost());
    }

    public static boolean isTrustedOrigin(String value) {
        URI u = parseHttps(value);
        return u != null && HOST.equalsIgnoreCase(u.getHost())
                && (u.getPath() == null || u.getPath().isEmpty() || "/".equals(u.getPath()))
                && u.getQuery() == null && u.getFragment() == null;
    }
}

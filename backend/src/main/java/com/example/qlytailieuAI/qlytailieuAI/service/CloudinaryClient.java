package com.example.qlytailieuAI.qlytailieuAI.service;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.NoSuchFileException;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.util.HexFormat;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;

/**
 * Máy khách tối giản gọi REST API của Cloudinary (không cần thư viện ngoài).
 * File lưu dạng "raw", type "authenticated" (không có link công khai),
 * public_id = {folder}/{tên file}.
 */
public class CloudinaryClient {

    private final String cloudName;
    private final String apiKey;
    private final String apiSecret;
    private final String folder;
    private final String apiBase;
    private final HttpClient http = HttpClient.newBuilder()
            .followRedirects(HttpClient.Redirect.NORMAL)
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    public CloudinaryClient(String cloudName, String apiKey, String apiSecret, String folder) {
        this(cloudName, apiKey, apiSecret, folder, "https://api.cloudinary.com/v1_1");
    }

    CloudinaryClient(String cloudName, String apiKey, String apiSecret, String folder, String apiBase) {
        this.cloudName = cloudName;
        this.apiKey = apiKey;
        this.apiSecret = apiSecret;
        this.folder = folder == null ? "" : folder.replaceAll("^/+|/+$", "");
        this.apiBase = apiBase;
    }

    public String publicId(String filename) {
        return folder.isEmpty() ? filename : folder + "/" + filename;
    }

    /** Chữ ký Cloudinary: sắp xếp tham số theo tên, nối k=v bằng '&', cộng secret rồi SHA-1. */
    static String sign(Map<String, String> params, String secret) {
        StringBuilder sb = new StringBuilder();
        new TreeMap<>(params).forEach((k, v) -> {
            if (v != null && !v.isEmpty()) {
                if (sb.length() > 0) sb.append('&');
                sb.append(k).append('=').append(v);
            }
        });
        try {
            MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
            return HexFormat.of().formatHex(sha1.digest((sb + secret).getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private Map<String, String> signedParams(String filename, boolean includeAssetFolder) {
        Map<String, String> params = new TreeMap<>();
        if (includeAssetFolder && !folder.isEmpty()) {
            params.put("asset_folder", folder);
        }
        params.put("public_id", publicId(filename));
        params.put("timestamp", String.valueOf(System.currentTimeMillis() / 1000));
        params.put("type", "authenticated");
        params.put("signature", sign(params, apiSecret));
        params.put("api_key", apiKey);
        return params;
    }

    private static String urlEncode(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8);
    }

    private String form(Map<String, String> params) {
        StringBuilder sb = new StringBuilder();
        params.forEach((k, v) -> {
            if (sb.length() > 0) sb.append('&');
            sb.append(urlEncode(k)).append('=').append(urlEncode(v));
        });
        return sb.toString();
    }

    public void upload(byte[] data, String filename) throws IOException {
        String boundary = UUID.randomUUID().toString().replace("-", "");
        ByteArrayOutputStream body = new ByteArrayOutputStream(data.length + 1024);
        for (Map.Entry<String, String> e : signedParams(filename, true).entrySet()) {
            body.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + e.getKey()
                    + "\"\r\n\r\n" + e.getValue() + "\r\n").getBytes(StandardCharsets.UTF_8));
        }
        body.write(("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\""
                + filename + "\"\r\nContent-Type: application/octet-stream\r\n\r\n")
                .getBytes(StandardCharsets.UTF_8));
        body.write(data);
        body.write(("\r\n--" + boundary + "--\r\n").getBytes(StandardCharsets.UTF_8));

        HttpRequest request = HttpRequest.newBuilder(URI.create(apiBase + "/" + cloudName + "/raw/upload"))
                .timeout(Duration.ofSeconds(120))
                .header("Content-Type", "multipart/form-data; boundary=" + boundary)
                .POST(HttpRequest.BodyPublishers.ofByteArray(body.toByteArray()))
                .build();
        HttpResponse<String> response = send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) {
            throw new IOException("Cloudinary từ chối upload (HTTP " + response.statusCode() + "): "
                    + abbreviate(response.body()));
        }
    }

    /** Tải nội dung file; ném {@link NoSuchFileException} nếu không có trên Cloudinary. */
    public byte[] download(String filename) throws IOException {
        HttpRequest request = HttpRequest.newBuilder(URI.create(
                        apiBase + "/" + cloudName + "/raw/download?" + form(signedParams(filename, false))))
                .timeout(Duration.ofSeconds(120))
                .GET()
                .build();
        HttpResponse<byte[]> response = send(request, HttpResponse.BodyHandlers.ofByteArray());
        if (response.statusCode() == 404) {
            throw new NoSuchFileException(filename);
        }
        if (response.statusCode() != 200) {
            throw new IOException("Cloudinary trả lỗi khi tải file (HTTP " + response.statusCode() + ")");
        }
        return response.body();
    }

    public void delete(String filename) throws IOException {
        HttpRequest request = HttpRequest.newBuilder(URI.create(apiBase + "/" + cloudName + "/raw/destroy"))
                .timeout(Duration.ofSeconds(30))
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(form(signedParams(filename, false))))
                .build();
        HttpResponse<String> response = send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) {
            throw new IOException("Cloudinary không xoá được file (HTTP " + response.statusCode() + "): "
                    + abbreviate(response.body()));
        }
    }

    private <T> HttpResponse<T> send(HttpRequest request, HttpResponse.BodyHandler<T> handler) throws IOException {
        try {
            return http.send(request, handler);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("Bị ngắt khi gọi Cloudinary", e);
        }
    }

    private static String abbreviate(String s) {
        return s == null ? "" : (s.length() > 300 ? s.substring(0, 300) : s);
    }
}

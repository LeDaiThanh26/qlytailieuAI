package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.dto.response.SourceResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.Document;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentVersion;
import com.example.qlytailieuAI.qlytailieuAI.entity.ExtractedContent;
import com.example.qlytailieuAI.qlytailieuAI.entity.TextChunk;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Shared helper to extract real page, slide, or sheet locations from TextChunk metadata and content.
 */
public final class ChunkLocationHelper {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final Pattern SLIDE_PATTERN = Pattern.compile("(?m)^##\\s+Slide\\s+(\\d+)\\b");
    private static final Pattern SHEET_PATTERN = Pattern.compile("(?m)^###\\s+Bảng:\\s+([^\\r\\n]+)");

    private ChunkLocationHelper() {}

    public record Location(Integer page, String sheet) {}

    public static Integer resolvePageFast(String meta, String chunkContent) {
        if (meta != null && !meta.isBlank()) {
            try {
                JsonNode node = MAPPER.readTree(meta);
                if (node.hasNonNull("page") && node.get("page").isInt()) {
                    return node.get("page").asInt();
                }
            } catch (Exception ignored) {
            }
        }
        if (chunkContent != null && !chunkContent.isEmpty()) {
            return findFirstMatchInt(SLIDE_PATTERN, chunkContent);
        }
        return null;
    }

    public static Location resolveLocation(TextChunk chunk) {
        if (chunk == null) return new Location(null, null);

        Integer page = null;
        String sheet = null;

        String meta = chunk.getMetadata();
        if (meta != null && !meta.isBlank()) {
            try {
                JsonNode node = MAPPER.readTree(meta);
                if (node.hasNonNull("page") && node.get("page").isInt()) {
                    page = node.get("page").asInt();
                }
                if (node.hasNonNull("sheet")) {
                    String s = node.get("sheet").asText("").trim();
                    if (!s.isEmpty()) sheet = s;
                }
            } catch (Exception ignored) {
                // Ignore malformed JSON metadata and fall back to text heuristics
            }
        }

        String chunkContent = chunk.getContent() != null ? chunk.getContent() : "";

        if (page == null) {
            page = findFirstMatchInt(SLIDE_PATTERN, chunkContent);
        }
        if (sheet == null) {
            sheet = findFirstMatchStr(SHEET_PATTERN, chunkContent);
        }

        if (page == null || sheet == null) {
            ExtractedContent ec = chunk.getExtractedContent();
            String fullText = ec != null ? ec.getContent() : null;
            if (fullText != null && !fullText.isEmpty() && !chunkContent.isEmpty()) {
                String normFull = fullText.replace("\r\n", "\n");
                String normChunk = chunkContent.replace("\r\n", "\n");
                String probe = normChunk.substring(0, Math.min(80, normChunk.length()));
                int idx = normFull.indexOf(probe);
                if (idx >= 0) {
                    String prefix = normFull.substring(0, idx + probe.length());
                    if (page == null) {
                        page = findLastMatchInt(SLIDE_PATTERN, prefix);
                    }
                    if (sheet == null) {
                        sheet = findLastMatchStr(SHEET_PATTERN, prefix);
                    }
                }
            }
        }

        return new Location(page, sheet);
    }

    public static SourceResponse toSourceResponse(TextChunk chunk, Float score, String preferredSnippet) {
        ExtractedContent ec = chunk.getExtractedContent();
        DocumentVersion version = ec != null ? ec.getDocumentVersion() : null;
        Document document = version != null ? version.getDocument() : null;
        Location loc = resolveLocation(chunk);

        String snippet = (preferredSnippet != null && !preferredSnippet.isBlank())
                ? preferredSnippet
                : (chunk.getContent() != null ? chunk.getContent() : "");
        if (snippet.length() > 450) {
            snippet = snippet.substring(0, 447) + "...";
        }

        String fmt = (document != null && document.getDocumentType() != null)
                ? document.getDocumentType().trim().toLowerCase()
                : null;

        return SourceResponse.builder()
                .documentId(document != null ? document.getId() : null)
                .documentTitle(document != null ? document.getTitle() : "Tài liệu")
                .versionId(version != null ? version.getId() : null)
                .chunkId(chunk.getId())
                .chunkIndex(chunk.getSequenceNumber())
                .page(loc.page())
                .sheet(loc.sheet())
                .documentFormat(fmt)
                .snippet(snippet)
                .score(score)
                .build();
    }

    private static Integer findFirstMatchInt(Pattern p, String text) {
        Matcher m = p.matcher(text);
        return m.find() ? Integer.parseInt(m.group(1)) : null;
    }

    private static Integer findLastMatchInt(Pattern p, String text) {
        Matcher m = p.matcher(text);
        Integer last = null;
        while (m.find()) {
            last = Integer.parseInt(m.group(1));
        }
        return last;
    }

    private static String findFirstMatchStr(Pattern p, String text) {
        Matcher m = p.matcher(text);
        return m.find() ? m.group(1).trim() : null;
    }

    private static String findLastMatchStr(Pattern p, String text) {
        Matcher m = p.matcher(text);
        String last = null;
        while (m.find()) {
            last = m.group(1).trim();
        }
        return last;
    }
}

package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import com.example.qlytailieuAI.qlytailieuAI.entity.TextChunk;
import lombok.*;
import lombok.experimental.FieldDefaults;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class DocumentChunkResponse {

    Integer id;
    Integer sequenceNumber;
    Integer index;
    String content;
    String text;
    Integer page;
    Integer tokenCount;
    String vectorId;
    String metadata;

    public static DocumentChunkResponse fromEntity(TextChunk chunk) {
        String content = chunk.getContent();
        int tokenEstimate = 0;
        if (content != null && !content.isBlank()) {
            tokenEstimate = (int) Math.ceil(content.trim().split("\\s+").length * 1.3);
        }

        Integer seq = chunk.getSequenceNumber();

        return DocumentChunkResponse.builder()
                .id(chunk.getId())
                .sequenceNumber(seq)
                .index(seq != null ? seq - 1 : 0)
                .content(content)
                .text(content)
                .page(1)
                .tokenCount(tokenEstimate)
                .vectorId(chunk.getVectorId())
                .metadata(chunk.getMetadata())
                .build();
    }
}

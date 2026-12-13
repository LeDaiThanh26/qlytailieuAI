package com.example.qlytailieuAI.qlytailieuAI.dto.response;

import lombok.*;
import lombok.experimental.FieldDefaults;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class AiTextChunkResponse {

    Integer sequenceNumber;
    String content;
    String vectorId;
    String metadata;
}
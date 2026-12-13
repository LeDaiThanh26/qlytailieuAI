package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import lombok.*;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AiChatTurn {
    private String role;
    private String content;
}

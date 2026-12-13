package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import jakarta.validation.constraints.Size;
import lombok.*;

import java.util.List;

@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreateConversationRequest {

    @Size(max = 200, message = "Tiêu đề tối đa 200 ký tự")
    private String title;

    private List<String> documentIds;
}
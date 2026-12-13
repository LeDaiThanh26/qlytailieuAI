package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.util.List;

@Data
public class DocumentCopilotRequest {

    @NotBlank(message = "Vui lòng chọn đoạn văn bản cần phân tích")
    @Size(max = 8000, message = "Đoạn văn bản được chọn tối đa 8000 ký tự")
    private String selectedText;

    @NotBlank(message = "Thiếu loại thao tác copilot")
    private String action; // EXPLAIN | TRANSLATE | ASK

    @Size(max = 2000, message = "Câu hỏi tối đa 2000 ký tự")
    private String question;

    @Size(max = 16, message = "Mã ngôn ngữ không hợp lệ")
    private String targetLang;

    private List<AiChatTurn> history;
}

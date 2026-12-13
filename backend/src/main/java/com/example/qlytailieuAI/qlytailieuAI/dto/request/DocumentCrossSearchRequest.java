package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class DocumentCrossSearchRequest {

    @NotBlank(message = "Vui lòng chọn đoạn văn bản cần tìm chéo")
    @Size(max = 4000, message = "Đoạn văn bản tối đa 4000 ký tự")
    private String selectedText;

    private Integer topK;
}

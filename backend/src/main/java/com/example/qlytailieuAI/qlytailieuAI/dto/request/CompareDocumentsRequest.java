package com.example.qlytailieuAI.qlytailieuAI.dto.request;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class CompareDocumentsRequest {
    @NotNull(message = "Vui lòng chọn tài liệu thứ nhất")
    private Integer docAId;

    @NotNull(message = "Vui lòng chọn tài liệu thứ hai")
    private Integer docBId;

    @Size(max = 500, message = "Trọng tâm so sánh tối đa 500 ký tự")
    private String focus;
}

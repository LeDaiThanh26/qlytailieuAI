package com.example.qlytailieuAI.qlytailieuAI.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
@Entity
@Table(name = "TacVuXuLy")
public class ProcessingTask {

    @Id
    @Column(name = "MaTacVu")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaPhienBan", referencedColumnName = "MaPhienBan",
            foreignKey = @ForeignKey(name = "FK_processing_tasks_document_versions"))
    DocumentVersion documentVersion;

    @Column(name = "LoaiTacVu")
    String taskType;

    @Column(name = "TrangThai")
    String status;

    @Column(name = "ThongBaoLoi", columnDefinition = "TEXT")
    String errorMessage;

    @Column(name = "ThoiDiemBatDau")
    LocalDateTime startedAt;

    @Column(name = "ThoiDiemKetThuc")
    LocalDateTime finishedAt;

}

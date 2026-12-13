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
@Table(name = "NoiDungTrichXuat")
public class ExtractedContent {

    @Id
    @Column(name = "MaNoiDung")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaPhienBan", referencedColumnName = "MaPhienBan",
            foreignKey = @ForeignKey(name = "FK_extracted_contents_document_versions"))
    DocumentVersion documentVersion;

    @Column(name = "NoiDung", columnDefinition = "LONGTEXT")
    String content;

    @Column(name = "PhuongPhapTrichXuat")
    String extractionMethod;

    @Column(name = "NgonNgu", length = 10)
    String language;

    @Column(name = "TomTat", columnDefinition = "LONGTEXT")
    String summary;

    @Column(name = "NgayTao")
    LocalDateTime createdAt;
}

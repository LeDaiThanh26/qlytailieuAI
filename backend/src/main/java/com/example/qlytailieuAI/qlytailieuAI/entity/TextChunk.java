package com.example.qlytailieuAI.qlytailieuAI.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;
import lombok.*;
import lombok.experimental.FieldDefaults;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
@Entity
@Table(name = "DoanVanBan")
public class TextChunk {

    @Id
    @Column(name = "MaDoan")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaNoiDung", referencedColumnName = "MaNoiDung",
            foreignKey = @ForeignKey(name = "FK_text_chunks_extracted_contents"))
    ExtractedContent extractedContent;

    @Column(name = "SoThuTu")
    Integer sequenceNumber;

    @Column(name = "NoiDungDoan", columnDefinition = "TEXT")
    String content;

    @Column(name = "MaVector", length = 100)
    String vectorId;

    @Column(name = "SieuDuLieu", columnDefinition = "JSON")
    String metadata;

    @Column(name = "NgayTao")
    LocalDateTime createdAt;

}

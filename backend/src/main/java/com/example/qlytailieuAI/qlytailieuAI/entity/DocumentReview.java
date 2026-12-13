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
@Table(name = "KiemDuyetTaiLieu")
public class DocumentReview {

    @Id
    @Column(name = "MaKiemDuyet")
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Integer id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaPhienBan", referencedColumnName = "MaPhienBan",
            foreignKey = @ForeignKey(name = "FK_document_reviews_document_versions"))
    DocumentVersion documentVersion;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaNguoiKiemDuyet", referencedColumnName = "MaNguoiDung",
            foreignKey = @ForeignKey(name = "FK_document_reviews_users"))
    User reviewer;

    @Column(name = "KetQuaTuDuyet", columnDefinition = "TEXT")
    String autoReviewResult;

    @Column(name = "KetQuaKiemDuyet")
    String reviewResult;

    @Column(name = "LyDo", columnDefinition = "TEXT")
    String reason;

    @Column(name = "NgayKiemDuyet")
    LocalDateTime reviewedAt;

}

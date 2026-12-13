package com.example.qlytailieuAI.qlytailieuAI.entity;

import jakarta.persistence.*;
import lombok.*;
import lombok.experimental.FieldDefaults;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
@Entity
@Table(name = "TaiLieu_DanhMuc")
@IdClass(DocumentCategoryId.class)
public class DocumentCategory {

    @Id
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaTaiLieu", referencedColumnName = "MaTaiLieu",
            foreignKey = @ForeignKey(name = "FK_document_categories_documents"))
    Document document;

    @Id
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "MaDanhMuc", referencedColumnName = "MaDanhMuc",
            foreignKey = @ForeignKey(name = "FK_document_categories_categories"))
    Category category;

}

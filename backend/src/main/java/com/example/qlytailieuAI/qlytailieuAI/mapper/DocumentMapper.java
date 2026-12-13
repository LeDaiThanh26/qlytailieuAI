package com.example.qlytailieuAI.qlytailieuAI.mapper;

import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.DocumentVersionResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.Document;
import com.example.qlytailieuAI.qlytailieuAI.entity.DocumentVersion;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;

@Mapper(componentModel = "spring")
public interface DocumentMapper {

    @Mapping(source = "id", target = "id")
    @Mapping(source = "uploader.id", target = "uploaderId")
    @Mapping(source = "uploader.fullName", target = "uploaderName")
    @Mapping(source = "uploader.email", target = "uploaderEmail")
    @Mapping(source = "folder.id", target = "folderId")
    @Mapping(source = "folder.name", target = "folderName")
    @Mapping(target = "originalFilename", ignore = true)
    @Mapping(target = "fileSize", ignore = true)
    @Mapping(target = "currentVersion", ignore = true)
    DocumentResponse toDocumentResponse(Document document);

    @Mapping(source = "document.id", target = "documentId")
    DocumentVersionResponse toVersionResponse(DocumentVersion version);
}